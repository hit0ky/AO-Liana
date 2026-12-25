using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal static class PortalLog
{
    private static readonly string path = Environment.GetEnvironmentVariable("AO_LIANA_PORTAL_DEBUG");
    public static void Write(string message)
    {
        if (string.IsNullOrEmpty(path)) return;
        try { File.AppendAllText(path, DateTime.Now.ToString("HH:mm:ss.fff") + " " + message + Environment.NewLine); } catch { }
    }
}

internal static class NativeInput
{
    [StructLayout(LayoutKind.Sequential)]
    public struct POINT { public int X; public int Y; }
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
    [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT point);
    [DllImport("user32.dll", EntryPoint = "GetWindowLong")] public static extern int GetWindowLongPtr(IntPtr window, int index);
    [DllImport("user32.dll", EntryPoint = "SetWindowLong")] public static extern int SetWindowLongPtr(IntPtr window, int index, int value);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr window, IntPtr insertAfter, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr window, StringBuilder name, int maxCount);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr window, StringBuilder text, int maxCount);
    public delegate bool EnumWindowProc(IntPtr window, IntPtr param);
    [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EnumWindowProc callback, IntPtr param);
}

internal static class OverlayForeground
{
    internal enum Target { None = 0, Game = 1, App = 2 }

    private static readonly uint OwnPid = (uint)Process.GetCurrentProcess().Id;
    private static readonly IntPtr HwndTopMost = new IntPtr(-1);
    private static readonly IntPtr HwndNotTopMost = new IntPtr(-2);
    private const uint SwpNoSize = 0x0001;
    private const uint SwpNoMove = 0x0002;
    private const uint SwpNoActivate = 0x0010;
    private static IntPtr cachedWindow;
    private static uint cachedPid;
    private static Target cachedTarget;

    public static Target Current(bool settings)
    {
        Target target = Classify();
        if (settings && target == Target.None) return Target.Game;
        return target;
    }

    private static Target Classify()
    {
        IntPtr foreground = NativeInput.GetForegroundWindow();
        if (foreground == IntPtr.Zero) return Target.None;
        uint pid;
        NativeInput.GetWindowThreadProcessId(foreground, out pid);
        if (pid == 0) return Target.None;
        if (foreground == cachedWindow && pid == cachedPid) return cachedTarget;
        Target target = Target.None;
        if (pid == OwnPid) target = Target.App;
        if (target == Target.None)
        {
            try
            {
                using (Process process = Process.GetProcessById((int)pid))
                {
                    string name = process.ProcessName.ToLowerInvariant();
                    if (name.Contains("albion") && !name.Contains("liana")) target = Target.Game;
                }
            }
            catch
            {
                try
                {
                    StringBuilder title = new StringBuilder(256);
                    NativeInput.GetWindowText(foreground, title, title.Capacity);
                    string text = title.ToString().ToLowerInvariant();
                    if (text.Contains("albion online") && !text.Contains("liana")) target = Target.Game;
                    else if (text.Contains("ao liana")) target = Target.App;
                }
                catch { }
            }
        }
        cachedWindow = foreground;
        cachedPid = pid;
        cachedTarget = target;
        return target;
    }

    public static bool Allowed(bool settings)
    {
        return Current(settings) != Target.None;
    }

    // Topmost tool windows over the app's own window swallow the first Alt+Tab press.
    // While AO Liana is foreground keep overlays owned by the main window and non-topmost
    // so they stay above it without interfering with the task switcher.
    public static void ApplyLayer(Form window, Form appOwner, bool overApp)
    {
        if (window == null || window.IsDisposed) return;
        if (overApp)
        {
            if (appOwner != null && !appOwner.IsDisposed && !ReferenceEquals(window.Owner, appOwner)) window.Owner = appOwner;
            if (window.TopMost) window.TopMost = false;
            if (window.IsHandleCreated) NativeInput.SetWindowPos(window.Handle, HwndNotTopMost, 0, 0, 0, 0, SwpNoMove | SwpNoSize | SwpNoActivate);
        }
        else
        {
            if (window.Owner != null) window.Owner = null;
            if (!window.TopMost) window.TopMost = true;
            if (window.IsHandleCreated) NativeInput.SetWindowPos(window.Handle, HwndTopMost, 0, 0, 0, 0, SwpNoMove | SwpNoSize | SwpNoActivate);
        }
    }
}

internal struct OcrWord
{
    public int Line;
    public int X;
    public int Y;
    public int Width;
    public int Height;
    public string Text;
}

internal sealed class OcrWorker : IDisposable
{
    private readonly string scriptPath;
    private readonly object sync = new object();
    private Process process;
    private StreamWriter input;
    private volatile bool ready;
    private volatile bool dead;
    private int requestId;
    private readonly List<OcrWord> pending = new List<OcrWord>();
    private bool done;
    private bool ok;
    private int originX;
    private int originY;

    public OcrWorker(string scriptPath) { this.scriptPath = scriptPath; }

    public bool Ready { get { return ready && !dead; } }
    public bool Dead { get { return dead; } }

    public void Start()
    {
        try
        {
            string powerShell = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "WindowsPowerShell\\v1.0\\powershell.exe");
            if (!File.Exists(powerShell)) powerShell = "powershell.exe";
            var info = new ProcessStartInfo(powerShell,
                "-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File \"" + scriptPath + "\"");
            info.UseShellExecute = false;
            info.CreateNoWindow = true;
            info.RedirectStandardInput = true;
            info.RedirectStandardOutput = true;
            info.RedirectStandardError = true;
            info.WorkingDirectory = Path.GetDirectoryName(scriptPath);
            process = new Process();
            process.StartInfo = info;
            if (!process.Start()) { dead = true; return; }
            input = process.StandardInput;
            process.ErrorDataReceived += delegate { };
            process.BeginErrorReadLine();
            var reader = new Thread(ReadLoop);
            reader.IsBackground = true;
            reader.Start();
        }
        catch (Exception error) { PortalLog.Write("worker start failed: " + error.Message); dead = true; }
    }

    private void ReadLoop()
    {
        try
        {
            StreamReader output = process.StandardOutput;
            string line;
            while ((line = output.ReadLine()) != null)
            {
                if (line.StartsWith("READY", StringComparison.Ordinal))
                {
                    ready = true;
                    PortalLog.Write("worker ready");
                    lock (sync) { Monitor.PulseAll(sync); }
                    continue;
                }
                if (line.StartsWith("FATAL", StringComparison.Ordinal))
                {
                    PortalLog.Write("worker fatal: " + line);
                    dead = true;
                    lock (sync) { done = true; Monitor.PulseAll(sync); }
                    continue;
                }
                string[] parts = line.Split(' ');
                if (parts.Length >= 3 && parts[0] == "R")
                {
                    int id;
                    if (!int.TryParse(parts[1], out id)) continue;
                    lock (sync)
                    {
                        if (id != requestId) continue;
                        if (parts[2] == "OK")
                        {
                            ok = true;
                            if (parts.Length >= 5)
                            {
                                int.TryParse(parts[3], out originX);
                                int.TryParse(parts[4], out originY);
                            }
                        }
                        else if (parts[2] == "END")
                        {
                            done = true;
                            Monitor.PulseAll(sync);
                        }
                        else if (parts[2] == "ERR")
                        {
                            PortalLog.Write("worker err: " + line);
                            done = true;
                            ok = false;
                            Monitor.PulseAll(sync);
                        }
                    }
                    continue;
                }
                if (parts.Length >= 8 && parts[0] == "W")
                {
                    int id, lineIndex, x, y, w, h;
                    if (!int.TryParse(parts[1], out id) || !int.TryParse(parts[2], out lineIndex) ||
                        !int.TryParse(parts[3], out x) || !int.TryParse(parts[4], out y) ||
                        !int.TryParse(parts[5], out w) || !int.TryParse(parts[6], out h)) continue;
                    string text;
                    try { text = Encoding.UTF8.GetString(Convert.FromBase64String(parts[7])); }
                    catch { continue; }
                    lock (sync)
                    {
                        if (id != requestId || done) continue;
                        pending.Add(new OcrWord { Line = lineIndex, X = x + originX, Y = y + originY, Width = w, Height = h, Text = text });
                    }
                }
            }
        }
        catch (Exception error) { PortalLog.Write("worker read failed: " + error.Message); }
        dead = true;
        lock (sync) { done = true; Monitor.PulseAll(sync); }
    }

    public List<OcrWord> Recognize(Rectangle screenRect)
    {
        lock (sync)
        {
            if (dead || !ready || process == null || input == null) return null;
            requestId++;
            int id = requestId;
            pending.Clear();
            done = false;
            ok = false;
            originX = screenRect.X;
            originY = screenRect.Y;
            try
            {
                input.WriteLine("rect " + id + " " + screenRect.X + " " + screenRect.Y + " " + screenRect.Width + " " + screenRect.Height);
                input.Flush();
            }
            catch { dead = true; return null; }
            int deadline = Environment.TickCount + 5000;
            while (!done && !dead)
            {
                int wait = unchecked(deadline - Environment.TickCount);
                if (wait <= 0) break;
                Monitor.Wait(sync, wait);
            }
            if (!done)
            {
                dead = true;
                try { if (process != null && !process.HasExited) process.Kill(); } catch { }
                return null;
            }
            if (!ok) return new List<OcrWord>();
            return new List<OcrWord>(pending);
        }
    }

    public void Dispose()
    {
        dead = true;
        try { if (input != null) { input.WriteLine("quit"); input.Flush(); } } catch { }
        try { if (process != null) process.WaitForExit(250); } catch { }
        try { if (process != null && !process.HasExited) process.Kill(); } catch { }
        try { if (input != null) input.Close(); } catch { }
        try { if (process != null) process.Dispose(); } catch { }
        input = null;
        process = null;
        lock (sync) { done = true; Monitor.PulseAll(sync); }
    }
}

internal sealed class PortalDetector : IDisposable
{
    private readonly Func<Rectangle?> overlayBounds;
    private readonly string scriptPath;
    private readonly string zonesPath;
    private readonly int port;
    private readonly object gate = new object();
    private readonly ZoneMatcher matcher = new ZoneMatcher();
    private Thread thread;
    private OcrWorker worker;
    private volatile bool running = true;
    private string currentZone = "";
    private string currentKind = "";
    private string postedZone = "";
    private string postedKind = "";
    private int currentClosesInMs;
    private int postedClosesInMs;
    private int missTicks;
    private int lastOcrTick;
    private int cursorX = int.MinValue;
    private int cursorY = int.MinValue;
    private int lastMoveTick;
    private uint cachedPid;
    private string loggedState = "";

    public PortalDetector(Func<Rectangle?> overlayBounds, string scriptPath, string zonesPath, int port)
    {
        this.overlayBounds = overlayBounds;
        this.scriptPath = scriptPath;
        this.zonesPath = zonesPath;
        this.port = port;
        LoadZones();
        PortalLog.Write("detector start zones=" + matcher.Count + " script=" + File.Exists(scriptPath));
        thread = new Thread(Loop);
        thread.IsBackground = true;
        thread.Start();
    }

    private void Loop()
    {
        while (running)
        {
            Thread.Sleep(80);
            try { Tick(); } catch { }
        }
        DisposeWorker();
    }

    private void Tick()
    {
        Rectangle? bounds = overlayBounds();
        if (!bounds.HasValue) { LogState("overlay-inactive"); ResetSession(); return; }
        if (!IsGameForeground(NativeInput.GetForegroundWindow())) { LogState("not-game-foreground"); ResetSession(); return; }
        LogState("game-foreground");
        NativeInput.POINT point;
        if (!NativeInput.GetCursorPos(out point)) return;
        int now = Environment.TickCount;
        int moved = cursorX == int.MinValue ? 9999 : Math.Abs(point.X - cursorX) + Math.Abs(point.Y - cursorY);
        if (moved > 3 || cursorX == int.MinValue)
        {
            cursorX = point.X;
            cursorY = point.Y;
            lastMoveTick = now;
            return;
        }
        if (bounds.Value.Contains(point.X, point.Y)) return;
        if (unchecked(now - lastMoveTick) < 240) return;
        if (unchecked(now - lastOcrTick) < 380) return;
        lastOcrTick = now;
        PortalLog.Write("ocr tick cursor=" + point.X + "," + point.Y + " overlay=" + bounds.Value);
        OcrWorker current;
        lock (gate) { current = worker; }
        if (current == null)
        {
            if (!File.Exists(scriptPath)) return;
            PortalLog.Write("starting worker");
            current = new OcrWorker(scriptPath);
            lock (gate) { worker = current; }
            current.Start();
            return;
        }
        if (current.Dead)
        {
            PortalLog.Write("worker dead");
            if (ReferenceEquals(current, worker)) DisposeWorker();
            return;
        }
        if (!current.Ready) return;
        Rectangle capture = CaptureArea(point.X, point.Y, Screen.PrimaryScreen.Bounds);
        List<OcrWord> words = current.Recognize(capture);
        if (words == null)
        {
            PortalLog.Write("ocr null");
            if (ReferenceEquals(current, worker)) DisposeWorker();
            return;
        }
        PortalHit found = MatchZone(words, bounds.Value);
        PortalLog.Write("ocr words=" + words.Count + " found=" + (found == null ? "" : found.Kind + ":" + found.Zone) + (found != null && found.ClosesInMs > 0 ? " closes=" + found.ClosesInMs : ""));
        if (found != null)
        {
            missTicks = 0;
            bool samePortal = found.Zone == currentZone && found.Kind == currentKind;
            if (!samePortal) currentClosesInMs = 0;
            if (found.ClosesInMs > 0) currentClosesInMs = found.ClosesInMs;
            currentZone = found.Zone;
            currentKind = found.Kind;
            PublishIfChanged();
        }
        else
        {
            // Tooltip gone: after a few misses allow the same portal to be reported again.
            missTicks++;
            if (missTicks >= 3)
            {
                currentZone = "";
                currentKind = "";
                currentClosesInMs = 0;
                postedZone = "";
                postedKind = "";
                postedClosesInMs = 0;
            }
        }
    }

    private void LogState(string state)
    {
        if (loggedState == state) return;
        loggedState = state;
        PortalLog.Write("state=" + state);
    }

    private void ResetSession()
    {
        DisposeWorker();
        cursorX = int.MinValue;
        cursorY = int.MinValue;
        currentZone = "";
        currentKind = "";
        currentClosesInMs = 0;
        postedZone = "";
        postedKind = "";
        postedClosesInMs = 0;
        missTicks = 0;
    }

    private void PublishIfChanged()
    {
        bool samePortal = currentZone == postedZone && currentKind == postedKind;
        if (samePortal && (currentClosesInMs <= 0 || postedClosesInMs > 0)) return;
        try
        {
            string body = "{\"zone\":\"" + currentZone.Replace("\\", "\\\\").Replace("\"", "\\\"") +
                "\",\"kind\":\"" + currentKind + "\",\"closesInMs\":" + currentClosesInMs + "}";
            var request = System.Net.WebRequest.Create("http://127.0.0.1:" + port + "/api/overlay/detected");
            request.Method = "POST";
            request.ContentType = "application/json";
            request.Timeout = 800;
            byte[] data = Encoding.UTF8.GetBytes(body);
            request.ContentLength = data.Length;
            using (Stream stream = request.GetRequestStream()) stream.Write(data, 0, data.Length);
            using (var response = request.GetResponse()) { }
            postedZone = currentZone;
            postedKind = currentKind;
            postedClosesInMs = currentClosesInMs;
            PortalLog.Write("posted " + currentKind + " zone=[" + currentZone + "] closes=" + currentClosesInMs);
        }
        catch (Exception error) { PortalLog.Write("post failed: " + error.Message); }
    }

    private void DisposeWorker()
    {
        OcrWorker current;
        lock (gate) { current = worker; worker = null; }
        if (current != null)
        {
            try { current.Dispose(); } catch { }
        }
    }

    private static Rectangle CaptureArea(int cursorX, int cursorY, Rectangle screen)
    {
        // Crop follows the cursor anywhere on screen; the tooltip usually opens above-left of the
        // hovered marker but flips right/below near screen edges, so the crop reaches both ways and
        // gets clamped into the screen bounds.
        int width = Math.Min(760, screen.Width);
        int height = Math.Min(620, screen.Height);
        int left = cursorX - 400;
        int top = cursorY - 220;
        if (left + width > screen.Right) left = screen.Right - width;
        if (top + height > screen.Bottom) top = screen.Bottom - height;
        left = Math.Max(screen.Left, left);
        top = Math.Max(screen.Top, top);
        return new Rectangle(left, top, width, height);
    }

    private bool IsGameForeground(IntPtr window)
    {
        if (window == IntPtr.Zero) return false;
        uint pid;
        NativeInput.GetWindowThreadProcessId(window, out pid);
        if (pid == 0) return false;
        if (pid == cachedPid) return true;
        try
        {
            using (Process process = Process.GetProcessById((int)pid))
            {
                string name = process.ProcessName.ToLowerInvariant();
                if (name.Contains("albion") && !name.Contains("liana"))
                {
                    cachedPid = pid;
                    return true;
                }
            }
        }
        catch { }
        cachedPid = 0;
        return false;
    }

    private sealed class PortalHit
    {
        public readonly string Zone;
        public readonly string Kind;
        public readonly int ClosesInMs;
        public PortalHit(string zone, string kind, int closesInMs) { Zone = zone; Kind = kind; ClosesInMs = closesInMs; }
    }

    private sealed class OcrLine
    {
        public List<OcrWord> Words;
        public List<string> Texts;
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
        public int MaxHeight;
    }

    private PortalHit MatchZone(List<OcrWord> words, Rectangle overlay)
    {
        if (words.Count == 0 || matcher.Count == 0) return null;
        var map = new SortedDictionary<int, List<OcrWord>>();
        foreach (OcrWord word in words)
        {
            int cx = word.X + word.Width / 2;
            int cy = word.Y + word.Height / 2;
            if (cx >= overlay.Left - 2 && cx <= overlay.Right + 2 && cy >= overlay.Top - 2 && cy <= overlay.Bottom + 2) continue;
            List<OcrWord> line;
            if (!map.TryGetValue(word.Line, out line)) { line = new List<OcrWord>(); map.Add(word.Line, line); }
            line.Add(word);
        }
        var lines = new List<OcrLine>();
        foreach (KeyValuePair<int, List<OcrWord>> entry in map)
        {
            List<OcrWord> lineWords = entry.Value;
            lineWords.Sort(delegate(OcrWord a, OcrWord b) { return a.X.CompareTo(b.X); });
            var info = new OcrLine();
            info.Words = lineWords;
            info.Texts = new List<string>();
            int left = int.MaxValue, top = int.MaxValue, right = int.MinValue, bottom = int.MinValue;
            foreach (OcrWord word in lineWords)
            {
                info.Texts.Add(word.Text);
                left = Math.Min(left, word.X);
                top = Math.Min(top, word.Y);
                right = Math.Max(right, word.X + word.Width);
                bottom = Math.Max(bottom, word.Y + word.Height);
                info.MaxHeight = Math.Max(info.MaxHeight, word.Height);
            }
            info.Left = left;
            info.Top = top;
            info.Right = right;
            info.Bottom = bottom;
            lines.Add(info);
        }
        // Only the portal tooltip counts: a bold zone line under a localized portal header.
        // Current-zone banners and the minimap HUD label have no such header and must be ignored.
        string ordinaryName = null;
        int ordinaryIndex = -1;
        for (int i = 0; i < lines.Count; i++)
        {
            OcrLine line = lines[i];
            string hit = matcher.MatchLine(line.Texts);
            if (hit != null && HasTooltipHeader(lines, i)) return new PortalHit(hit, "avalon", ReadClosesInMs(lines, i, line.MaxHeight));
            if (ordinaryName == null && HasPortalNamedHeader(lines, i))
            {
                string ordinary = ReadOrdinaryZone(line);
                if (ordinary != null) { ordinaryName = ordinary; ordinaryIndex = i; }
            }
        }
        return ordinaryName != null ? new PortalHit(ordinaryName, "ordinary", ReadClosesInMs(lines, ordinaryIndex, lines[ordinaryIndex].MaxHeight)) : null;
    }

    private static bool HasTooltipHeader(List<OcrLine> lines, int index)
    {
        OcrLine zone = lines[index];
        for (int i = 0; i < lines.Count; i++)
        {
            if (i == index) continue;
            OcrLine header = lines[i];
            int zoneHeight = Math.Max(zone.MaxHeight, 1);
            if (header.Bottom > zone.Top + zoneHeight / 4) continue;
            if (zone.Top - header.Bottom > zoneHeight * 2) continue;
            if (header.Right < zone.Left || header.Left > zone.Right) continue;
            if (HasPortalHeaderWord(header)) return true;
            if (LooksLikePortalHeader(header, zone)) return true;
        }
        return false;
    }

    private static bool HasPortalNamedHeader(List<OcrLine> lines, int index)
    {
        if (!HasTooltipHeader(lines, index)) return false;
        OcrLine zone = lines[index];
        int zoneHeight = Math.Max(zone.MaxHeight, 1);
        for (int i = 0; i < lines.Count; i++)
        {
            if (i == index) continue;
            OcrLine header = lines[i];
            if (header.Bottom > zone.Top + zoneHeight / 4) continue;
            if (zone.Top - header.Bottom > zoneHeight * 2) continue;
            if (header.Right < zone.Left || header.Left > zone.Right) continue;
            if (HasPortalHeaderWord(header)) return true;
        }
        return false;
    }

    private static string ReadOrdinaryZone(OcrLine line)
    {
        if (line == null || line.Texts == null || line.Texts.Count == 0) return null;
        var builder = new StringBuilder();
        foreach (string text in line.Texts)
        {
            if (string.IsNullOrEmpty(text)) continue;
            string part = text.Trim();
            if (part.Length == 0) continue;
            if (builder.Length > 0) builder.Append(' ');
            builder.Append(part);
        }
        string value = builder.ToString().Trim();
        if (value.Length < 3 || value.Length > 48) return null;
        int letters = 0;
        int words = 1;
        bool previousSpace = true;
        for (int i = 0; i < value.Length; i++)
        {
            char c = value[i];
            if (char.IsLetter(c)) { letters++; previousSpace = false; continue; }
            if (c == ' ')
            {
                if (previousSpace) return null;
                words++;
                previousSpace = true;
                continue;
            }
            if (c == '-' || c == '\'' || c == '\u2019' || c == '\u2010' || c == '\u2011')
            {
                previousSpace = false;
                continue;
            }
            return null;
        }
        if (previousSpace || letters < 3 || words > 5) return null;
        if (HasPortalHeaderWord(line)) return null;
        string lower = value.ToLowerInvariant();
        string[] blocked = { "travel", "portal", "enter", "leave", "exit", "use", "open", "close", "info", "zone", "avalon", "unstable", "click", "right", "press", "hold", "double" };
        for (int i = 0; i < blocked.Length; i++)
        {
            if (lower == blocked[i] || lower.StartsWith(blocked[i] + " ")) return null;
        }
        return value;
    }

    private static readonly string[] PortalHeaderWords = {
        "avalon", "awalon", "авалон", "нестабильн", "нестабільн", "unstable", "instabil", "inestable",
        "instável", "instavel", "instabile", "niestabiln", "karars", "портал", "portail", "portal", "portale",
        "путь", "пути", "путей", "шлях", "pfad", "chemin", "camino", "caminho", "sentiero",
        "travel", "reise", "путешеств", "переход", "перемещ", "перехід", "viaje", "viajar", "viagem",
        "voyage", "viaggio", "podróż", "reizen", "trip"
    };

    private static bool HasPortalHeaderWord(OcrLine line)
    {
        foreach (string text in line.Texts)
        {
            if (string.IsNullOrEmpty(text)) continue;
            var letters = new StringBuilder();
            bool separated = false;
            for (int i = 0; i < text.Length; i++)
            {
                char c = text[i];
                char lower = char.ToLowerInvariant(c);
                if ((lower >= 'a' && lower <= 'z') || (lower >= 'а' && lower <= 'я') || lower == 'ё' ||
                    (lower >= '0' && lower <= '9')) letters.Append(lower);
                else if (c == '-' || c == '_' || c == '\u2010' || c == '\u2011' || c == '\u2012' || c == '\u2013' || c == '\u2014' || c == '\u2015') separated = true;
            }
            string word = letters.ToString();
            if (word.Length < 3) continue;
            for (int i = 0; i < PortalHeaderWords.Length; i++)
            {
                if (word.IndexOf(PortalHeaderWords[i], StringComparison.Ordinal) >= 0) return true;
            }
            if (!separated && word.Length >= 5 && word.Length <= 10 && word[0] == 'a') return true;
        }
        return false;
    }

    private static bool LooksLikePortalHeader(OcrLine header, OcrLine zone)
    {
        int zoneWidth = Math.Max(zone.Right - zone.Left, 1);
        int zoneHeight = Math.Max(zone.MaxHeight, 1);
        int headerWidth = header.Right - header.Left;
        if (headerWidth <= 0 || headerWidth < zoneWidth / 4) return false;
        if (header.MaxHeight > zoneHeight + Math.Max(4, zoneHeight / 2)) return false;
        if (header.Left < zone.Left - zoneWidth / 2 || header.Left > zone.Left + zoneWidth / 2) return false;
        int chars = 0;
        foreach (string text in header.Texts)
        {
            if (!string.IsNullOrEmpty(text)) chars += text.Length;
        }
        return chars >= 2;
    }


    private const int MaxClosesMs = 7 * 24 * 60 * 60 * 1000;
    private static readonly Regex DurationTokenPattern = new Regex(@"(?<!\d)(\d{1,3})\s*([\p{L}]{1,12})", RegexOptions.CultureInvariant);
    private static readonly Regex ClockPattern = new Regex(@"(?<!\d)(\d{1,2}):(\d{2})(?::(\d{2}))?(?!\d)", RegexOptions.CultureInvariant);
    private static readonly string[] ClosingHintWords = {
        "clos", "expire", "remaining", "time left", "stays open", "left:",
        "закро", "закры", "закри", "зачин", "зачиня", "зачивает", "залиш", "остал", "остан", "оставш",
        "schliess", "schlie\u00df", "schlies", "endet", "verbleibend", "bleibt offen",
        "cierr", "fecha", "cerrar", "restant", "restante", "queda", "caduca",
        "chiude", "chius", "riman",
        "ferme", "fermeture",
        "sluit", "resterend", "verloopt",
        "zamkni", "zamyka", "pozostalo", "zostalo", "wygas"
    };

    private static string LineText(OcrLine line)
    {
        if (line == null || line.Texts == null) return "";
        var builder = new StringBuilder();
        foreach (string text in line.Texts)
        {
            if (string.IsNullOrEmpty(text)) continue;
            string part = text.Trim();
            if (part.Length == 0) continue;
            if (builder.Length > 0) builder.Append(' ');
            builder.Append(part);
        }
        return builder.ToString();
    }

    private static bool HasClosingHint(string text)
    {
        if (string.IsNullOrEmpty(text)) return false;
        string lower = text.ToLowerInvariant();
        for (int i = 0; i < ClosingHintWords.Length; i++)
        {
            if (lower.IndexOf(ClosingHintWords[i], StringComparison.Ordinal) >= 0) return true;
        }
        return false;
    }

    private static int ReadClosesInMs(List<OcrLine> lines, int zoneIndex, int zoneHeight)
    {
        if (lines == null || zoneIndex < 0 || zoneIndex >= lines.Count) return 0;
        OcrLine zone = lines[zoneIndex];
        int height = Math.Max(zoneHeight, 1);
        int marginX = Math.Max(height * 6, 80);
        int maxGap = Math.Max(height * 9, 120);
        var near = new List<OcrLine>();
        for (int i = 0; i < lines.Count; i++)
        {
            if (i == zoneIndex) continue;
            OcrLine line = lines[i];
            string candidateText = LineText(line);
            if (candidateText.Length == 0) continue;
            if (line.Bottom < zone.Top - maxGap || line.Top > zone.Bottom + maxGap) continue;
            if (line.Right < zone.Left - marginX || line.Left > zone.Right + marginX) continue;
            // Several OCR passes can report the same visual line; keep the longest reading only once.
            bool merged = false;
            for (int j = 0; j < near.Count; j++)
            {
                OcrLine other = near[j];
                int tolerance = Math.Max(Math.Max(line.MaxHeight, other.MaxHeight), 10) * 3 / 5;
                if (Math.Abs(line.Top - other.Top) <= tolerance && Math.Abs(line.Left - other.Left) <= Math.Max(height, 10) * 4)
                {
                    if (candidateText.Length > LineText(other).Length) near[j] = line;
                    merged = true;
                    break;
                }
            }
            if (!merged) near.Add(line);
        }
        if (near.Count == 0) return 0;
        near.Sort(delegate(OcrLine a, OcrLine b) { return a.Top.CompareTo(b.Top); });

        for (int i = 0; i < near.Count; i++)
        {
            string text = LineText(near[i]);
            if (!HasClosingHint(text)) continue;
            int ms = ParseClosesDuration(text);
            if (ms <= 0)
            {
                // Tooltip text may wrap: "Closes in" and the duration can be split over two lines.
                int lineHeight = Math.Max(near[i].MaxHeight, 1);
                int bestNeighbor = -1;
                int bestDistance = int.MaxValue;
                for (int j = 0; j < near.Count; j++)
                {
                    if (j == i) continue;
                    OcrLine other = near[j];
                    if (Math.Abs(other.Top - near[i].Top) <= Math.Max(lineHeight / 2, 4)) continue;
                    int gap = other.Top >= near[i].Top ? other.Top - near[i].Bottom : near[i].Top - other.Bottom;
                    if (gap < -lineHeight || gap > lineHeight * 2 + 12) continue;
                    if (other.Right < near[i].Left - lineHeight * 10 || other.Left > near[i].Right + lineHeight * 10) continue;
                    int distance = Math.Abs(other.Top - near[i].Top);
                    if (distance < bestDistance) { bestDistance = distance; bestNeighbor = j; }
                }
                if (bestNeighbor >= 0)
                {
                    string neighborText = LineText(near[bestNeighbor]);
                    ms = near[i].Top <= near[bestNeighbor].Top
                        ? ParseClosesDuration(text + " " + neighborText)
                        : ParseClosesDuration(neighborText + " " + text);
                }
            }
            if (ms > 0) return Math.Min(ms, MaxClosesMs);
        }

        // No closing hint recognized (OCR noise): accept a nearby duration line right under the zone.
        int fallbackLimit = Math.Max(height * 4, 60);
        for (int i = 0; i < near.Count; i++)
        {
            OcrLine line = near[i];
            if (line.Top < zone.Bottom - height || line.Top > zone.Bottom + fallbackLimit) continue;
            int ms = ParseClosesDuration(LineText(line));
            if (ms > 0) return Math.Min(ms, MaxClosesMs);
        }
        return 0;
    }

    private static int ParseClosesDuration(string text)
    {
        if (string.IsNullOrEmpty(text)) return 0;
        string lower = text.ToLowerInvariant();
        long total = 0;
        MatchCollection matches = DurationTokenPattern.Matches(lower);
        for (int i = 0; i < matches.Count; i++)
        {
            Match match = matches[i];
            int value;
            if (!int.TryParse(match.Groups[1].Value, out value) || value <= 0) continue;
            int unit = DurationUnitMs(match.Groups[2].Value);
            if (unit <= 0) continue;
            total += (long)value * unit;
            if (total >= MaxClosesMs) return MaxClosesMs;
        }
        if (total <= 0)
        {
            Match clock = ClockPattern.Match(lower);
            if (clock.Success)
            {
                int hours = 0, minutes = 0, seconds = 0;
                bool parsed = int.TryParse(clock.Groups[1].Value, out hours);
                if (parsed) parsed = int.TryParse(clock.Groups[2].Value, out minutes);
                if (parsed && clock.Groups[3].Success) parsed = int.TryParse(clock.Groups[3].Value, out seconds);
                if (parsed && minutes < 60 && seconds < 60)
                    total = ((long)hours * 3600L + (long)minutes * 60L + (long)seconds) * 1000L;
            }
        }
        if (total <= 0) return 0;
        if (total > MaxClosesMs) total = MaxClosesMs;
        return (int)total;
    }

    private static int DurationUnitMs(string word)
    {
        switch (word)
        {
            case "d": case "day": case "days":
            case "tag": case "tage": case "tagen":
            case "dia": case "dias": case "d\u00eda": case "d\u00edas":
            case "jour": case "jours":
            case "giorno": case "giorni":
            case "dzien": case "dzie\u0144": case "dni":
            case "dag": case "dagen":
            case "д": case "дн": case "дня": case "дней": case "день": case "дні": case "днів":
                return 86400000;
            case "h": case "hr": case "hrs": case "hour": case "hours":
            case "stunde": case "stunden": case "std":
            case "hora": case "horas":
            case "heure": case "heures":
            case "ora": case "ore":
            case "uur": case "godz": case "godzina": case "godziny": case "godzin":
            case "ч": case "час": case "часа": case "часов":
            case "год": case "година": case "години": case "годин":
                return 3600000;
            case "m": case "min": case "mins": case "minute": case "minutes": case "minuten":
            case "minuto": case "minutos": case "minuti": case "minuut": case "minut": case "minuty":
            case "м": case "мин": case "минута": case "минуты": case "минут":
            case "хв": case "хвилина": case "хвилини": case "хвилин":
                return 60000;
            case "s": case "sec": case "secs": case "second": case "seconds":
            case "sek": case "sekunde": case "sekunden":
            case "seg": case "segundo": case "segundos":
            case "seconde": case "secondes":
            case "secondo": case "secondi": case "seconden": case "sekund": case "sekundy":
            case "с": case "сек": case "секунда": case "секунды": case "секунд":
                return 1000;
        }
        return 0;
    }

    private void LoadZones()
    {
        try
        {
            if (!File.Exists(zonesPath)) return;
            string json = File.ReadAllText(zonesPath, Encoding.UTF8);
            int i = 0;
            SkipWhitespace(json, ref i);
            if (i >= json.Length || json[i] != '{') return;
            i++;
            while (i < json.Length)
            {
                SkipWhitespace(json, ref i);
                if (i >= json.Length || json[i] == '}') break;
                if (json[i] != '"') break;
                string key = ReadJsonString(json, ref i);
                if (key == null) break;
                SkipWhitespace(json, ref i);
                if (i >= json.Length || json[i] != ':') break;
                i++;
                matcher.Add(key);
                SkipJsonValue(json, ref i);
                SkipWhitespace(json, ref i);
                if (i < json.Length && json[i] == ',') i++;
            }
        }
        catch { }
    }

    private static void SkipWhitespace(string text, ref int index)
    {
        while (index < text.Length && char.IsWhiteSpace(text[index])) index++;
    }

    private static string ReadJsonString(string text, ref int index)
    {
        if (index >= text.Length || text[index] != '"') return null;
        index++;
        var builder = new StringBuilder();
        while (index < text.Length)
        {
            char c = text[index++];
            if (c == '"') return builder.ToString();
            if (c != '\\') { builder.Append(c); continue; }
            if (index >= text.Length) break;
            char escape = text[index++];
            if (escape == 'u' && index + 4 <= text.Length)
            {
                int code;
                if (int.TryParse(text.Substring(index, 4), System.Globalization.NumberStyles.HexNumber, System.Globalization.CultureInfo.InvariantCulture, out code))
                    builder.Append((char)code);
                index += 4;
            }
            else if (escape == 'n') builder.Append('\n');
            else if (escape == 't') builder.Append('\t');
            else if (escape == 'r') builder.Append('\r');
            else builder.Append(escape);
        }
        return null;
    }

    private static void SkipJsonValue(string text, ref int index)
    {
        SkipWhitespace(text, ref index);
        if (index >= text.Length) return;
        char c = text[index];
        if (c == '"') { ReadJsonString(text, ref index); return; }
        if (c == '{' || c == '[')
        {
            int depth = 0;
            while (index < text.Length)
            {
                char current = text[index];
                if (current == '"') { ReadJsonString(text, ref index); continue; }
                index++;
                if (current == '{' || current == '[') depth++;
                else if (current == '}' || current == ']')
                {
                    depth--;
                    if (depth == 0) return;
                }
            }
            return;
        }
        while (index < text.Length && text[index] != ',' && text[index] != '}' && text[index] != ']' && !char.IsWhiteSpace(text[index])) index++;
    }

    public void Dispose()
    {
        running = false;
        Thread joinThread = thread;
        thread = null;
        if (joinThread != null)
        {
            try { joinThread.Join(700); } catch { }
        }
        DisposeWorker();
    }
}

internal sealed class ZoneMatcher
{
    private const int MinCandidateLength = 10;
    private const int MaxCandidateLength = 16;
    private readonly Dictionary<string, string> exactZones = new Dictionary<string, string>();
    private readonly List<KeyValuePair<string, string>> zoneList = new List<KeyValuePair<string, string>>();

    public int Count { get { return exactZones.Count; } }

    public void Add(string name)
    {
        if (string.IsNullOrEmpty(name)) return;
        string normalized = Normalize(name);
        if (normalized.Length < 4 || exactZones.ContainsKey(normalized)) return;
        exactZones[normalized] = name;
        zoneList.Add(new KeyValuePair<string, string>(normalized, name));
    }

    public string MatchLine(List<string> line)
    {
        if (line == null || line.Count == 0 || zoneList.Count == 0) return null;
        return Match(new List<List<string>> { line });
    }

    public string Match(List<List<string>> lines)
    {
        if (lines == null || lines.Count == 0 || zoneList.Count == 0) return null;
        string exact = null;
        string fuzzyZone = null;
        int fuzzyDistance = int.MaxValue;
        int fuzzyGap = int.MaxValue;
        for (int l = 0; l < lines.Count; l++)
        {
            List<string> line = lines[l];
            if (line == null) continue;
            for (int i = 0; i < line.Count; i++)
            {
                StringBuilder raw = new StringBuilder();
                for (int span = 1; span <= 3 && i + span <= line.Count; span++)
                {
                    raw.Append(line[i + span - 1]);
                    string text = TrimEdges(raw.ToString());
                    string normalized = Normalize(text);
                    if (normalized.Length < MinCandidateLength || normalized.Length > MaxCandidateLength) continue;
                    string hit;
                    if (exactZones.TryGetValue(normalized, out hit))
                    {
                        if (exact == null) exact = hit;
                        continue;
                    }
                    if (exact != null || !PlausibleName(text, normalized)) continue;
                    string zone;
                    int distance, gap;
                    if (!FindClosest(normalized, out zone, out distance, out gap)) continue;
                    if (distance < fuzzyDistance || (distance == fuzzyDistance && gap < fuzzyGap))
                    {
                        fuzzyDistance = distance;
                        fuzzyGap = gap;
                        fuzzyZone = zone;
                    }
                }
            }
        }
        return exact != null ? exact : fuzzyZone;
    }

    private bool FindClosest(string candidate, out string zone, out int distance, out int gap)
    {
        zone = null;
        distance = int.MaxValue;
        gap = int.MaxValue;
        int bestKeyLength = 0;
        int runnerUp = int.MaxValue;
        int maxDistance = candidate.Length >= 12 ? 10 : 6;
        for (int i = 0; i < zoneList.Count; i++)
        {
            string key = zoneList[i].Key;
            if (Math.Abs(key.Length - candidate.Length) * 2 > maxDistance) continue;
            int d = EditDistance(candidate, key, maxDistance);
            if (d < 0) continue;
            if (d < distance)
            {
                runnerUp = distance;
                distance = d;
                zone = zoneList[i].Value;
                bestKeyLength = key.Length;
            }
            else if (d < runnerUp) runnerUp = d;
        }
        if (zone == null || distance >= runnerUp || (distance >= 8 && runnerUp < distance + 2))
        {
            zone = null;
            distance = int.MaxValue;
            gap = int.MaxValue;
            return false;
        }
        gap = Math.Abs(bestKeyLength - candidate.Length);
        return true;
    }

    private static bool[,] BuildConfusion()
    {
        string[] pairs = { "il", "i1", "l1", "i!", "l!", "1!", "i?", "l?", "1?", "i|", "l|", "1|", "o0", "s5", "s$", "a4", "e3", "b6", "b8", "g9", "z2", "vw", "uw", "ij", "jl", "os", "oc" };
        var map = new bool[128, 128];
        for (int p = 0; p < pairs.Length; p++)
        {
            char a = pairs[p][0], b = pairs[p][1];
            map[a, b] = true;
            map[b, a] = true;
        }
        return map;
    }

    private static readonly bool[,] Confusion = BuildConfusion();

    private static bool IsConfusable(char a, char b)
    {
        if (a >= 128 || b >= 128) return false;
        return Confusion[a, b];
    }

    private static bool PlausibleName(string text, string normalized)
    {
        if (text.Length < 9 || text.Length > 22) return false;
        int letters = 0, digits = 0, separators = 0, junk = 0, run = 0;
        for (int i = 0; i < text.Length; i++)
        {
            char c = text[i];
            if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')) { letters++; run++; }
            else if (c >= '0' && c <= '9') { digits++; run++; }
            else if (IsSeparator(c))
            {
                if (run == 0) return false;
                separators++;
                run = 0;
            }
            else junk++;
        }
        if (run == 0 || separators < 1 || separators > 2) return false;
        if (digits > 2 || junk > 2) return false;
        if (letters < 9 || letters > 16) return false;
        return letters + digits == normalized.Length;
    }

    private static bool IsSeparator(char c)
    {
        return c == '-' || c == '\u2010' || c == '\u2011' || c == '\u2012' || c == '\u2013' || c == '\u2014' || c == '\u2015' || c == '_' || c == '~' || c == '=';
    }

    private static string TrimEdges(string text)
    {
        int start = 0;
        int end = text.Length;
        while (start < end && !char.IsLetterOrDigit(text[start])) start++;
        while (end > start && !char.IsLetterOrDigit(text[end - 1])) end--;
        return start >= end ? "" : text.Substring(start, end - start);
    }

    private static int EditDistance(string a, string b, int limit)
    {
        if (Math.Abs(a.Length - b.Length) * 2 > limit) return -1;
        int[] previous = new int[b.Length + 1];
        int[] current = new int[b.Length + 1];
        for (int j = 0; j <= b.Length; j++) previous[j] = j * 2;
        for (int i = 1; i <= a.Length; i++)
        {
            current[0] = i * 2;
            int rowMin = current[0];
            for (int j = 1; j <= b.Length; j++)
            {
                int cost = a[i - 1] == b[j - 1] ? 0 : IsConfusable(a[i - 1], b[j - 1]) ? 1 : 2;
                int value = Math.Min(Math.Min(previous[j] + 2, current[j - 1] + 2), previous[j - 1] + cost);
                current[j] = value;
                if (value < rowMin) rowMin = value;
            }
            if (rowMin > limit) return -1;
            int[] swap = previous;
            previous = current;
            current = swap;
        }
        int result = previous[b.Length];
        return result <= limit ? result : -1;
    }

    private static string Normalize(string value)
    {
        if (string.IsNullOrEmpty(value)) return "";
        var builder = new StringBuilder(value.Length);
        for (int i = 0; i < value.Length; i++)
        {
            char c = value[i];
            if (c >= 'A' && c <= 'Z') builder.Append((char)(c + 32));
            else if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) builder.Append(c);
        }
        return builder.ToString();
    }
}

internal static class LegacyDataPaths
{
    // Legacy "AvalonAtlas" folder from earlier builds; kept so settings and history survive updates.
    public const string FolderName = "AvalonAtlas";

    public static string Root
    {
        get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), FolderName); }
    }

    public static string Combine(string child)
    {
        return Path.Combine(Root, child);
    }
}

internal sealed class DesktopConfig
{
    public bool Autostart;
    public bool Transparent;
    public int Width;
    public int Height;

    public static string FilePath
    {
        get
        {
            return LegacyDataPaths.Combine("desktop.json");
        }
    }

    public static DesktopConfig Load()
    {
        var config = new DesktopConfig();
        try
        {
            string path = FilePath;
            if (!File.Exists(path)) return config;
            string json = File.ReadAllText(path);
            int at = FindValue(json, "autostart");
            if (at >= 0 && string.Compare(json, at, "true", 0, 4, StringComparison.OrdinalIgnoreCase) == 0) config.Autostart = true;
            int transparentAt = FindValue(json, "transparent");
            if (transparentAt >= 0 && string.Compare(json, transparentAt, "true", 0, 4, StringComparison.OrdinalIgnoreCase) == 0) config.Transparent = true;
            int width = ReadInt(json, FindValue(json, "width"));
            int height = ReadInt(json, FindValue(json, "height"));
            if (width > 0 && height > 0)
            {
                config.Width = Math.Min(3840, Math.Max(800, width));
                config.Height = Math.Min(2160, Math.Max(560, height));
            }
        }
        catch (Exception error) { PortalLog.Write("desktop config failed: " + error.Message); }
        return config;
    }

    private static int FindValue(string json, string key)
    {
        string token = "\"" + key + "\"";
        int index = json.IndexOf(token, StringComparison.Ordinal);
        if (index < 0) return -1;
        index += token.Length;
        while (index < json.Length && char.IsWhiteSpace(json[index])) index++;
        if (index >= json.Length || json[index] != ':') return -1;
        index++;
        while (index < json.Length && char.IsWhiteSpace(json[index])) index++;
        return index;
    }

    private static int ReadInt(string json, int index)
    {
        if (index < 0 || index >= json.Length) return 0;
        int sign = 1;
        if (json[index] == '-') { sign = -1; index++; }
        int value = 0;
        bool any = false;
        while (index < json.Length && json[index] >= '0' && json[index] <= '9')
        {
            any = true;
            value = value * 10 + (json[index] - '0');
            index++;
            if (value > 100000) { value = 100000; break; }
        }
        return any ? value * sign : 0;
    }
}

internal static class AutoStart
{
    private const string RunKey = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";
    private const string ValueName = "AOLiana";

    public static void Sync(bool enabled)
    {
        try
        {
            using (RegistryKey key = Registry.CurrentUser.CreateSubKey(RunKey))
            {
                if (key == null) return;
                if (enabled) key.SetValue(ValueName, "\"" + Application.ExecutablePath + "\" --autostart", RegistryValueKind.String);
                else key.DeleteValue(ValueName, false);
            }
        }
        catch (Exception error) { PortalLog.Write("autostart sync failed: " + error.Message); }
    }
}

internal static class Program
{
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindow(string className, string windowName);
    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr window, int command);
    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr window);

    [STAThread]
    private static void Main(string[] args)
    {
        bool autostartArg = false;
        if (args != null)
        {
            for (int i = 0; i < args.Length; i++)
                if (string.Equals(args[i], "--autostart", StringComparison.OrdinalIgnoreCase)) autostartArg = true;
        }
        bool created;
        using (var instance = new Mutex(true, "Local\\AvalonAtlasDesktop", out created))
        {
            if (!created)
            {
                bool signaled = false;
                try
                {
                    using (EventWaitHandle show = EventWaitHandle.OpenExisting("Local\\AvalonAtlasShow"))
                    {
                        show.Set();
                        signaled = true;
                    }
                }
                catch { }
                if (!signaled)
                {
                    IntPtr window = FindWindow(null, "AO Liana");
                    if (window != IntPtr.Zero) { ShowWindow(window, 9); SetForegroundWindow(window); }
                }
                try
                {
                    var request = System.Net.WebRequest.Create("http://127.0.0.1:4179/api/sync/refresh");
                    request.Timeout = 1500;
                    using (var response = request.GetResponse()) { }
                }
                catch { }
                return;
            }
            DesktopConfig config = DesktopConfig.Load();
            bool createdEvent;
            using (var showEvent = new EventWaitHandle(false, EventResetMode.AutoReset, "Local\\AvalonAtlasShow", out createdEvent))
            {
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new AtlasWindow(config, autostartArg && config.Autostart, showEvent));
            }
        }
    }
}

internal enum CloseWindowChoice { Cancel, Tray, Exit }

internal sealed class CloseChoiceDialog : Form
{
    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

    private readonly Font bodyFont = new Font("Segoe UI", 9.5f, FontStyle.Regular);
    private readonly Font titleFont = new Font("Segoe UI", 13.5f, FontStyle.Bold);
    private readonly Font buttonFont = new Font("Segoe UI", 9.5f, FontStyle.Regular);
    private readonly Font primaryFont = new Font("Segoe UI", 9.5f, FontStyle.Bold);

    public CloseWindowChoice Choice { get; private set; }

    public CloseChoiceDialog()
    {
        Choice = CloseWindowChoice.Cancel;
        Text = "AO Liana";
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        MinimizeBox = false;
        ShowInTaskbar = false;
        ShowIcon = false;
        StartPosition = FormStartPosition.CenterParent;
        TopMost = true;
        AutoScaleMode = AutoScaleMode.None;
        BackColor = Color.FromArgb(15, 21, 31);
        ForeColor = Color.FromArgb(232, 238, 246);

        Font = bodyFont;

        float scale = 1f;
        try
        {
            using (var graphics = Graphics.FromHwnd(IntPtr.Zero)) scale = graphics.DpiX / 96f;
        }
        catch { }
        if (scale <= 0f || float.IsNaN(scale) || float.IsInfinity(scale)) scale = 1f;

        const string titleText = "Закрыть окно AO Liana?";
        const string bodyText = "Выберите, закрыть программу полностью или скрыть окно в трей.\r\nВ трее AO Liana продолжит работать: захват, лут-логер и оверлей останутся активными.";
        const string cancelText = "Отмена";
        const string exitText = "Закрыть полностью";
        const string trayText = "Оставить в трее";

        int accentHeight = Scaled(3f, scale);
        int marginX = Scaled(26f, scale);
        int marginTop = Scaled(24f, scale);
        int marginBottom = Scaled(24f, scale);
        int gap = Scaled(10f, scale);
        int padX = Scaled(12f, scale);

        var cancel = CreateButton(cancelText, buttonFont, Color.FromArgb(22, 30, 42), Color.FromArgb(42, 54, 71), Color.FromArgb(203, 213, 225), Color.FromArgb(30, 41, 59));
        var exit = CreateButton(exitText, buttonFont, Color.FromArgb(36, 26, 32), Color.FromArgb(91, 42, 51), Color.FromArgb(252, 165, 165), Color.FromArgb(49, 33, 42));
        var tray = CreateButton(trayText, primaryFont, Color.FromArgb(15, 118, 110), Color.FromArgb(20, 184, 166), Color.White, Color.FromArgb(20, 184, 166));

        SizeButton(cancel, cancelText, buttonFont, padX, Scaled(38f, scale), scale);
        SizeButton(exit, exitText, buttonFont, padX, Scaled(38f, scale), scale);
        SizeButton(tray, trayText, primaryFont, padX, Scaled(38f, scale), scale);
        int buttonHeight = Math.Max(cancel.Height, Math.Max(exit.Height, tray.Height));
        cancel.Height = buttonHeight;
        exit.Height = buttonHeight;
        tray.Height = buttonHeight;

        int totalButtons = cancel.Width + gap + exit.Width + gap + tray.Width;
        int clientWidth = Math.Max(Scaled(500f, scale), totalButtons + marginX * 2);
        int contentWidth = clientWidth - marginX * 2;

        int titleHeight = TextRenderer.MeasureText(titleText, titleFont, new Size(contentWidth, int.MaxValue), TextFormatFlags.WordBreak | TextFormatFlags.NoPrefix).Height + Scaled(4f, scale);
        int bodyHeight = TextRenderer.MeasureText(bodyText, bodyFont, new Size(contentWidth, int.MaxValue), TextFormatFlags.WordBreak | TextFormatFlags.NoPrefix).Height + Scaled(6f, scale);
        int titleY = marginTop + accentHeight;
        int bodyY = titleY + titleHeight + Scaled(10f, scale);
        int buttonsY = bodyY + bodyHeight + Scaled(20f, scale);
        int clientHeight = buttonsY + buttonHeight + marginBottom;
        ClientSize = new Size(clientWidth, clientHeight);

        var accent = new Panel
        {
            Location = new Point(0, 0),
            Size = new Size(clientWidth, accentHeight),
            BackColor = Color.FromArgb(45, 212, 191)
        };
        var title = new Label
        {
            AutoSize = false,
            Location = new Point(marginX, titleY),
            Size = new Size(contentWidth, titleHeight),
            Text = titleText,
            Font = titleFont,
            ForeColor = Color.FromArgb(240, 245, 250),
            BackColor = BackColor
        };
        var body = new Label
        {
            AutoSize = false,
            Location = new Point(marginX, bodyY),
            Size = new Size(contentWidth, bodyHeight),
            Text = bodyText,
            Font = bodyFont,
            ForeColor = Color.FromArgb(148, 163, 184),
            BackColor = BackColor
        };

        int right = clientWidth - marginX;
        tray.Location = new Point(right - tray.Width, buttonsY);
        exit.Location = new Point(tray.Left - gap - exit.Width, buttonsY);
        cancel.Location = new Point(exit.Left - gap - cancel.Width, buttonsY);

        cancel.Click += delegate { Choice = CloseWindowChoice.Cancel; DialogResult = DialogResult.Cancel; };
        exit.Click += delegate { Choice = CloseWindowChoice.Exit; DialogResult = DialogResult.OK; };
        tray.Click += delegate { Choice = CloseWindowChoice.Tray; DialogResult = DialogResult.Yes; };

        Controls.Add(accent);
        Controls.Add(title);
        Controls.Add(body);
        Controls.Add(cancel);
        Controls.Add(exit);
        Controls.Add(tray);
        AcceptButton = tray;
        CancelButton = cancel;
    }

    private static int Scaled(float value, float scale)
    {
        return (int)Math.Round(value * scale);
    }

    private static void SizeButton(Button button, string text, Font font, int padX, int minHeight, float scale)
    {
        Size textSize = TextRenderer.MeasureText(text, font, new Size(int.MaxValue, int.MaxValue), TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix);
        button.Size = new Size(textSize.Width + padX * 2 + Scaled(8f, scale), Math.Max(minHeight, textSize.Height + Scaled(14f, scale)));
    }

    private static Button CreateButton(string text, Font font, Color back, Color border, Color fore, Color hover)
    {
        var button = new Button
        {
            Text = text,
            AutoSize = false,
            Font = font,
            FlatStyle = FlatStyle.Flat,
            UseVisualStyleBackColor = false,
            BackColor = back,
            ForeColor = fore,
            Cursor = Cursors.Hand
        };
        button.FlatAppearance.BorderSize = 1;
        button.FlatAppearance.BorderColor = border;
        button.FlatAppearance.MouseOverBackColor = hover;
        button.FlatAppearance.MouseDownBackColor = hover;
        return button;
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        try
        {
            int enabled = 1;
            if (DwmSetWindowAttribute(Handle, 20, ref enabled, sizeof(int)) != 0)
                DwmSetWindowAttribute(Handle, 19, ref enabled, sizeof(int));
        }
        catch { }
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (!disposing) return;
        try { bodyFont.Dispose(); } catch { }
        try { titleFont.Dispose(); } catch { }
        try { buttonFont.Dispose(); } catch { }
        try { primaryFont.Dispose(); } catch { }
    }
}

internal sealed class AtlasWindow : Form
{
    private readonly WebView2 web;
    private readonly Label status;
    private Process server;
    private CoreWebView2Environment environment;
    private volatile OverlayWindow overlay;
    private LootOverlayWindow lootOverlay;
    private BuffAlertWindow buffAlert;
    private bool lootOverlayEnabled;
    private string lootOverlayCorner = "br";
    private int? lootOverlayX;
    private int? lootOverlayY;
    private double lootOverlayScaleX = 1.0;
    private double lootOverlayScaleY = 1.0;
    private double lootOverlayOpacity = 0.94;
    private int lootOverlayRows = 5;
    private bool lootOverlayCollapsed;
    private bool lootOverlayEdit;
    private readonly List<string> pendingLootRows = new List<string>();
    private PortalDetector detector;
    private string pendingCorner;
    private bool pendingMove;
    private bool pendingHidden;
    private double pendingOpacity = 0.85;
    private double pendingScaleX = 1.0;
    private double pendingScaleY = 1.0;
    private int? pendingX;
    private int? pendingY;
    private volatile bool closing;
    private readonly DesktopConfig desktopConfig;
    private readonly EventWaitHandle showEvent;
    private bool startHidden;
    private bool allowVisible;
    private bool initialized;
    private bool initializing;
    private bool startupHandled;
    private bool showListenerStarted;
    private bool watcherStarted;
    private bool trayReady;
    private bool albionHandled;
    private bool autostartEnabled;
    private bool exiting;
    private bool closeChoiceOpen;
    private bool trayHintShown;
    private NotifyIcon trayIcon;
    private ContextMenuStrip trayMenu;
    private bool appTransparent;
    private static readonly Color AppNormalBackColor = Color.FromArgb(13, 17, 23);
    private const double AppTransparentOpacity = 0.9;
    internal const int Port = 4179;

    public AtlasWindow(DesktopConfig config, bool startHidden, EventWaitHandle showEvent)
    {
        desktopConfig = config ?? new DesktopConfig();
        this.startHidden = startHidden;
        this.showEvent = showEvent;
        allowVisible = !startHidden;
        autostartEnabled = desktopConfig.Autostart;
        Text = "AO Liana";
        MinimumSize = new Size(800, 560);
        StartPosition = FormStartPosition.CenterScreen;
        WindowState = FormWindowState.Normal;
        ApplyWindowResolution(desktopConfig.Width, desktopConfig.Height);
        BackColor = AppNormalBackColor;
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
        status = new Label { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter,
            ForeColor = Color.FromArgb(201, 209, 217), Text = "Запуск AO Liana…" };
        web = new WebView2 { Dock = DockStyle.Fill, Visible = false };
        web.DefaultBackgroundColor = AppNormalBackColor;
        Controls.Add(web);
        Controls.Add(status);
        appTransparent = desktopConfig.Transparent;
        ApplyAppTransparency(appTransparent);
        Shown += delegate { EnsureTrayReady(); EnsureInitialized(); };
        AutoStart.Sync(autostartEnabled);
        SetupTray();
    }

    protected override void SetVisibleCore(bool value)
    {
        if (!allowVisible)
        {
            value = false;
            if (!IsHandleCreated) CreateHandle();
        }
        base.SetVisibleCore(value);
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        if (closing) return;
        EnsureTrayReady();
        if (!showListenerStarted) { showListenerStarted = true; StartShowListener(); }
        if (!startupHandled)
        {
            startupHandled = true;
            if (startHidden) StartAlbionWatcher();
        }
    }

    protected override void OnActivated(EventArgs e)
    {
        base.OnActivated(e);
        if (closing) return;
        OverlayWindow activeOverlay = overlay;
        if (activeOverlay != null && !activeOverlay.IsDisposed) activeOverlay.OnAppActivated();
        if (lootOverlay != null && !lootOverlay.IsDisposed) lootOverlay.OnAppActivated();
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (e.CloseReason == CloseReason.UserClosing && !exiting)
        {
            e.Cancel = true;
            if (closeChoiceOpen) return;
            closeChoiceOpen = true;
            try
            {
                using (var dialog = new CloseChoiceDialog())
                {
                    dialog.ShowDialog(this);
                    if (dialog.Choice == CloseWindowChoice.Tray)
                    {
                        HideToTray();
                    }
                    else if (dialog.Choice == CloseWindowChoice.Exit)
                    {
                        exiting = true;
                        BeginInvoke(new Action(delegate { Close(); }));
                    }
                }
            }
            catch (Exception ex)
            {
                PortalLog.Write("close choice dialog failed: " + ex);
                HideToTray();
            }
            finally
            {
                closeChoiceOpen = false;
            }
            return;
        }
        closing = true;
        DisableTray();
        if (detector != null) { try { detector.Dispose(); } catch { } detector = null; }
        if (overlay != null) { try { overlay.Close(); } catch { } }
        if (lootOverlay != null) { try { lootOverlay.Close(); } catch { } lootOverlay = null; }
        if (buffAlert != null) { try { buffAlert.Close(); } catch { } buffAlert = null; }
        pendingLootRows.Clear();
        StopServer();
        base.OnFormClosing(e);
    }

    private void SetupTray()
    {
        trayMenu = new ContextMenuStrip();
        var openItem = new ToolStripMenuItem("Открыть AO Liana");
        openItem.Click += delegate { ShowMainFromTray(); };
        var hideItem = new ToolStripMenuItem("Свернуть в трей");
        hideItem.Click += delegate { HideToTray(); };
        var exitItem = new ToolStripMenuItem("Выход");
        exitItem.Click += delegate { exiting = true; Close(); };
        trayMenu.Items.Add(openItem);
        trayMenu.Items.Add(hideItem);
        trayMenu.Items.Add(new ToolStripSeparator());
        trayMenu.Items.Add(exitItem);
        trayIcon = new NotifyIcon();
        trayIcon.Icon = Icon != null ? Icon : SystemIcons.Application;
        trayIcon.Text = "AO Liana";
        trayIcon.ContextMenuStrip = trayMenu;
        trayIcon.DoubleClick += delegate { ShowMainFromTray(); };
        trayIcon.BalloonTipClicked += delegate { ShowMainFromTray(); };
    }

    private void EnsureTrayReady()
    {
        if (trayReady || trayIcon == null) return;
        try { trayIcon.Visible = true; trayReady = true; } catch { }
    }

    private void DisableTray()
    {
        if (trayIcon != null)
        {
            try { trayIcon.Visible = false; trayIcon.Dispose(); } catch { }
            trayIcon = null;
        }
        if (trayMenu != null)
        {
            try { trayMenu.Dispose(); } catch { }
            trayMenu = null;
        }
        trayReady = false;
    }

    private void ShowTrayBalloon(string title, string text, ToolTipIcon icon)
    {
        if (trayIcon == null) return;
        try { trayIcon.ShowBalloonTip(4000, title, text, icon); } catch { }
    }

    private void ShowMainFromTray()
    {
        if (closing || IsDisposed) return;
        startHidden = false;
        allowVisible = true;
        EnsureTrayReady();
        if (trayIcon != null) { try { trayIcon.Text = "AO Liana"; } catch { } }
        if (!Visible) Show();
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        try { Activate(); BringToFront(); } catch { }
        EnsureInitialized();
    }

    private void HideToTray()
    {
        if (closing || IsDisposed) return;
        Hide();
        if (trayIcon != null) { try { trayIcon.Text = "AO Liana — работает в трее"; } catch { } }
        if (!trayHintShown)
        {
            trayHintShown = true;
            ShowTrayBalloon("AO Liana", "Окно скрыто в трей. Захват, лут-логер и оверлей продолжают работать.", ToolTipIcon.Info);
        }
    }

    private void StartShowListener()
    {
        if (showEvent == null) return;
        var thread = new Thread(delegate()
        {
            try
            {
                while (!closing)
                {
                    bool signaled;
                    try { signaled = showEvent.WaitOne(400); }
                    catch { return; }
                    if (closing) return;
                    if (signaled)
                    {
                        try { BeginInvoke(new Action(ShowMainFromTray)); } catch { }
                    }
                }
            }
            catch { }
        });
        thread.IsBackground = true;
        thread.Name = "ShowListener";
        thread.Start();
    }

    private void StartAlbionWatcher()
    {
        if (watcherStarted) return;
        watcherStarted = true;
        var thread = new Thread(delegate()
        {
            try
            {
                while (!closing)
                {
                    if (IsAlbionRunning())
                    {
                        if (closing) return;
                        try { BeginInvoke(new Action(OnAlbionDetected)); } catch { }
                        return;
                    }
                    Thread.Sleep(1200);
                }
            }
            catch (Exception error) { PortalLog.Write("albion watcher failed: " + error.Message); }
        });
        thread.IsBackground = true;
        thread.Name = "AlbionWatcher";
        thread.Start();
    }

    private static bool IsAlbionRunning()
    {
        try
        {
            Process[] processes = Process.GetProcesses();
            bool found = false;
            for (int i = 0; i < processes.Length; i++)
            {
                Process process = processes[i];
                try
                {
                    string name = process.ProcessName ?? "";
                    if (name.IndexOf("albion", StringComparison.OrdinalIgnoreCase) >= 0 &&
                        name.IndexOf("liana", StringComparison.OrdinalIgnoreCase) < 0) found = true;
                }
                catch { }
                finally { try { process.Dispose(); } catch { } }
            }
            return found;
        }
        catch (Exception error) { PortalLog.Write("albion scan failed: " + error.Message); }
        return false;
    }

    private void OnAlbionDetected()
    {
        if (closing || albionHandled) return;
        albionHandled = true;
        EnsureInitialized();
        if (!Visible) ShowTrayBalloon("AO Liana", "Albion Online запущен. AO Liana работает в трее — нажмите на значок, чтобы открыть окно.", ToolTipIcon.Info);
    }

    private async void EnsureInitialized()
    {
        if (closing || initialized || initializing) return;
        initializing = true;
        try { await InitializeAsync(); }
        catch (Exception error) { PortalLog.Write("initialize failed: " + error.Message); }
        finally { initializing = false; }
    }

    private void ApplyWindowResolution(int width, int height)
    {
        Rectangle area = IsHandleCreated ? Screen.FromControl(this).WorkingArea : Screen.PrimaryScreen.WorkingArea;
        int w, h;
        if (width <= 0 || height <= 0)
        {
            w = Math.Max(MinimumSize.Width, Math.Min(area.Width - 160, (int)(area.Width * 0.82)));
            h = Math.Max(MinimumSize.Height, Math.Min(area.Height - 160, (int)(area.Height * 0.86)));
        }
        else
        {
            w = Math.Max(MinimumSize.Width, Math.Min(width, Math.Max(MinimumSize.Width, area.Width)));
            h = Math.Max(MinimumSize.Height, Math.Min(height, Math.Max(MinimumSize.Height, area.Height)));
        }
        if (!IsHandleCreated)
        {
            StartPosition = FormStartPosition.CenterScreen;
            Width = w;
            Height = h;
            return;
        }
        int x = area.X + Math.Max(0, (area.Width - w) / 2);
        int y = area.Y + Math.Max(0, (area.Height - h) / 2);
        if (WindowState != FormWindowState.Normal) WindowState = FormWindowState.Normal;
        StartPosition = FormStartPosition.Manual;
        Bounds = new Rectangle(x, y, w, h);
    }

    private void ApplyAppTransparency(bool active)
    {
        double target = active ? AppTransparentOpacity : 1.0;
        if (Math.Abs(Opacity - target) > 0.001) Opacity = target;
        if (TransparencyKey != Color.Empty) TransparencyKey = Color.Empty;
        if (BackColor != AppNormalBackColor) BackColor = AppNormalBackColor;
    }

    private void HandleDesktopSignal(string signal)
    {
        if (closing || string.IsNullOrEmpty(signal)) return;
        if (signal.Trim() == "uninstall")
        {
            BeginUninstall();
            return;
        }
        bool? autostart = null;
        bool? transparent = null;
        int? width = null;
        int? height = null;
        string[] parts = signal.Split(';');
        for (int i = 0; i < parts.Length; i++)
        {
            string part = parts[i].Trim();
            int eq = part.IndexOf('=');
            if (eq <= 0) continue;
            string key = part.Substring(0, eq).Trim();
            string value = part.Substring(eq + 1).Trim();
            if (key == "autostart" && (value == "0" || value == "1")) autostart = value == "1";
            if (key == "transparent" && (value == "0" || value == "1")) transparent = value == "1";
            int parsed;
            if (key == "width" && int.TryParse(value, out parsed)) width = parsed;
            if (key == "height" && int.TryParse(value, out parsed)) height = parsed;
        }
        if (autostart.HasValue && autostart.Value != autostartEnabled)
        {
            autostartEnabled = autostart.Value;
            AutoStart.Sync(autostartEnabled);
        }
        if (transparent.HasValue && transparent.Value != appTransparent)
        {
            appTransparent = transparent.Value;
            desktopConfig.Transparent = appTransparent;
            ApplyAppTransparency(appTransparent);
        }
        if (width.HasValue && height.HasValue)
        {
            bool changed = width.Value != desktopConfig.Width || height.Value != desktopConfig.Height;
            desktopConfig.Width = width.Value;
            desktopConfig.Height = height.Value;
            if (changed) ApplyWindowResolution(width.Value, height.Value);
        }
    }

    private async Task InitializeAsync()
    {
        try
        {
            await StartServerAsync();
            if (closing) return;
            string profile = LegacyDataPaths.Combine("WebView2");
            Directory.CreateDirectory(profile);
            CoreWebView2Environment created = await CoreWebView2Environment.CreateAsync(null, profile);
            environment = created;
            if (!web.IsHandleCreated) { IntPtr webHandle = web.Handle; }
            await web.EnsureCoreWebView2Async(environment);
            if (closing) return;
            CoreWebView2 mainCore = web.CoreWebView2;
            mainCore.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs args)
            {
                args.Handled = true;
                OpenExternal(args.Uri);
            };
            mainCore.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs args)
            {
                string uri = args.Uri ?? "";
                if (uri.StartsWith("http://127.0.0.1:", StringComparison.OrdinalIgnoreCase) || uri.StartsWith("https://127.0.0.1:", StringComparison.OrdinalIgnoreCase)) return;
                if (uri.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                {
                    args.Cancel = true;
                    OpenExternal(uri);
                }
            };
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            detector = new PortalDetector(
                delegate
                {
                    OverlayWindow current = overlay;
                    return current != null && current.IsActive ? (Rectangle?)current.BoundsSnapshot : (Rectangle?)null;
                },
                Path.Combine(baseDir, "app", "overlay-ocr.ps1"),
                Path.Combine(baseDir, "app", "data", "zones.json"),
                Port);
            if (pendingCorner != null) ShowOverlay(pendingCorner, pendingX, pendingY, pendingMove, pendingHidden, pendingScaleX, pendingScaleY, pendingOpacity);
            if (lootOverlayEnabled)
            {
                ApplyLootConfigure(lootOverlayCorner, lootOverlayX, lootOverlayY, lootOverlayScaleX, lootOverlayScaleY, lootOverlayOpacity, lootOverlayRows, lootOverlayCollapsed, lootOverlayEdit);
                if (pendingLootRows.Count > 0)
                {
                    var queued = new List<string>(pendingLootRows);
                    pendingLootRows.Clear();
                    foreach (string row in queued) HandleLootEvent(row);
                }
            }
            web.Source = new Uri("http://127.0.0.1:" + Port + "/");
            status.Visible = false;
            web.Visible = true;
            web.BringToFront();
            initialized = true;
        }
        catch (Exception ex)
        {
            if (closing) return;
            initialized = false;
            StopServer();
            status.Text = "Не удалось запустить AO Liana.\n" + ex.Message;
            status.Visible = true;
            if (!Visible) ShowTrayBalloon("AO Liana", "Не удалось запустить AO Liana. Откройте окно из трея, чтобы увидеть подробности.", ToolTipIcon.Error);
        }
    }

    private void BeginUninstall()
    {
        if (closing || exiting) return;
        try
        {
            string root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            string exePath = Path.Combine(root, "AO Liana.exe");
            string sourceScript = Path.Combine(root, "app", "uninstall.ps1");
            if (!File.Exists(exePath) || !File.Exists(sourceScript))
            {
                PortalLog.Write("uninstall failed: application files were not found");
                ShowTrayBalloon("AO Liana", "Не удалось запустить удаление AO Liana.", ToolTipIcon.Error);
                return;
            }
            string localData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string dataPath = LegacyDataPaths.Root;
            string legacyDataPath = Path.Combine(localData, ".avalon-atlas");
            string uninstallDir = Path.Combine(Path.GetTempPath(), "ao-liana-uninstall-" + Process.GetCurrentProcess().Id);
            Directory.CreateDirectory(uninstallDir);
            string script = Path.Combine(uninstallDir, "apply-uninstall.ps1");
            File.Copy(sourceScript, script, true);
            string errorPath = Path.Combine(uninstallDir, "uninstall-error.txt");
            try { if (File.Exists(errorPath)) File.Delete(errorPath); } catch { }
            string powerShell = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "WindowsPowerShell\\v1.0\\powershell.exe");
            if (!File.Exists(powerShell)) powerShell = "powershell.exe";
            string arguments = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File \"" + script + "\"" +
                " -WaitPid " + Process.GetCurrentProcess().Id +
                " -Target \"" + root + "\"" +
                " -ExeName \"AO Liana.exe\"" +
                " -RunValueName \"AOLiana\"" +
                " -DataPath \"" + dataPath + "\"" +
                " -LegacyDataPath \"" + legacyDataPath + "\"" +
                " -LogPath \"" + Path.Combine(uninstallDir, "uninstall.log") + "\"" +
                " -ErrorPath \"" + errorPath + "\"";
            var info = new ProcessStartInfo(powerShell, arguments)
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                WorkingDirectory = Path.GetTempPath()
            };
            PortalLog.Write("uninstall starting: " + root);
            Process uninstaller = Process.Start(info);
            if (uninstaller == null)
            {
                PortalLog.Write("uninstall failed to start");
                ShowTrayBalloon("AO Liana", "Не удалось запустить удаление AO Liana.", ToolTipIcon.Error);
                return;
            }
            try { uninstaller.Dispose(); } catch { }
            exiting = true;
            Close();
        }
        catch (Exception error)
        {
            PortalLog.Write("uninstall signal failed: " + error.Message);
            ShowTrayBalloon("AO Liana", "Не удалось запустить удаление AO Liana.", ToolTipIcon.Error);
        }
    }

    private void HandleUpdateSignal(string signal)
    {
        if (closing || exiting || string.IsNullOrEmpty(signal)) return;
        const string prefix = "install:";
        if (!signal.StartsWith(prefix, StringComparison.Ordinal)) return;
        try
        {
            string staging = Encoding.UTF8.GetString(Convert.FromBase64String(signal.Substring(prefix.Length).Trim()));
            string root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            string updatesDir = LegacyDataPaths.Combine("updates");
            string fullStaging = Path.GetFullPath(staging);
            string fullUpdates = Path.GetFullPath(updatesDir).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            if (!fullStaging.StartsWith(fullUpdates + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) return;
            if (!File.Exists(Path.Combine(fullStaging, "AO Liana.exe")) ||
                !File.Exists(Path.Combine(fullStaging, "app", "server.js")) ||
                !File.Exists(Path.Combine(fullStaging, "runtime", "node.exe"))) return;
            string script = Path.Combine(fullUpdates, "apply-update.ps1");
            if (!File.Exists(script)) return;
            string powerShell = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "WindowsPowerShell\\v1.0\\powershell.exe");
            if (!File.Exists(powerShell)) powerShell = "powershell.exe";
            string arguments = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File \"" + script + "\"" +
                " -WaitPid " + Process.GetCurrentProcess().Id +
                " -Source \"" + fullStaging + "\"" +
                " -Target \"" + root + "\"" +
                " -ExeName \"AO Liana.exe\"" +
                " -LogPath \"" + Path.Combine(fullUpdates, "install.log") + "\"" +
                " -ErrorPath \"" + Path.Combine(fullUpdates, "install-error.txt") + "\"";
            var info = new ProcessStartInfo(powerShell, arguments)
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                WorkingDirectory = fullUpdates
            };
            PortalLog.Write("update install starting: " + fullStaging);
            Process updater = Process.Start(info);
            if (updater == null)
            {
                PortalLog.Write("update install failed to start");
                ShowTrayBalloon("AO Liana", "Не удалось запустить установку обновления.", ToolTipIcon.Error);
                return;
            }
            try { updater.Dispose(); } catch { }
            exiting = true;
            Close();
        }
        catch (Exception error)
        {
            PortalLog.Write("update signal failed: " + error.Message);
            ShowTrayBalloon("AO Liana", "Не удалось запустить установку обновления.", ToolTipIcon.Error);
        }
    }

    private async Task StartServerAsync()
    {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        string node = Path.Combine(root, "runtime", "node.exe");
        string app = Path.Combine(root, "app");
        if (!File.Exists(node) || !File.Exists(Path.Combine(app, "server.js")))
            throw new FileNotFoundException("Не найдены файлы приложения. Распакуйте всю папку AO Liana.");
        var start = new ProcessStartInfo(node, "server.js");
        start.WorkingDirectory = app;
        start.UseShellExecute = false;
        start.CreateNoWindow = true;
        start.RedirectStandardOutput = true;
        start.RedirectStandardError = true;
        start.StandardOutputEncoding = new System.Text.UTF8Encoding(false);
        start.StandardErrorEncoding = new System.Text.UTF8Encoding(false);
        start.EnvironmentVariables["PORT"] = Port.ToString();
        start.EnvironmentVariables["AO_LIANA_DESKTOP"] = "1";
        var ready = new TaskCompletionSource<bool>();
        var errors = new StringBuilder();
        server = new Process { StartInfo = start, EnableRaisingEvents = true };
        server.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e)
        {
            if (e.Data == null) return;
            if (e.Data.Contains("AO Liana: http://")) ready.TrySetResult(true);
            const string marker = "AO-OVERLAY:";
            int index = e.Data.IndexOf(marker, StringComparison.Ordinal);
            if (index >= 0)
            {
                string signal = e.Data.Substring(index + marker.Length).Trim();
                try { BeginInvoke(new Action<string>(HandleOverlaySignal), signal); } catch { }
            }
            const string lootMarker = "AO-LOOT:";
            int lootIndex = e.Data.IndexOf(lootMarker, StringComparison.Ordinal);
            if (lootIndex >= 0)
            {
                string row = e.Data.Substring(lootIndex + lootMarker.Length).Trim();
                try { BeginInvoke(new Action<string>(HandleLootEvent), row); } catch { }
            }
            const string desktopMarker = "AO-DESKTOP:";
            int desktopIndex = e.Data.IndexOf(desktopMarker, StringComparison.Ordinal);
            if (desktopIndex >= 0)
            {
                string desktopSignal = e.Data.Substring(desktopIndex + desktopMarker.Length).Trim();
                try { BeginInvoke(new Action<string>(HandleDesktopSignal), desktopSignal); } catch { }
            }
            const string updateMarker = "AO-UPDATE:";
            int updateIndex = e.Data.IndexOf(updateMarker, StringComparison.Ordinal);
            if (updateIndex >= 0)
            {
                string updateSignal = e.Data.Substring(updateIndex + updateMarker.Length).Trim();
                try { BeginInvoke(new Action<string>(HandleUpdateSignal), updateSignal); } catch { }
            }
            const string alertMarker = "AO-ALERT:";
            int alertIndex = e.Data.IndexOf(alertMarker, StringComparison.Ordinal);
            if (alertIndex >= 0)
            {
                string alertSignal = e.Data.Substring(alertIndex + alertMarker.Length).Trim();
                try { BeginInvoke(new Action<string>(HandleBuffAlert), alertSignal); } catch { }
            }
        };
        server.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e)
        {
            if (e.Data != null) lock (errors) { errors.AppendLine(e.Data); }
        };
        server.Exited += delegate
        {
            lock (errors) { ready.TrySetException(new Exception(errors.Length > 0 ? errors.ToString() : "Локальный сервер завершился.")); }
        };
        if (!server.Start()) throw new Exception("Не удалось запустить локальный сервер.");
        server.BeginOutputReadLine();
        server.BeginErrorReadLine();
        if (await Task.WhenAny(ready.Task, Task.Delay(15000)) != ready.Task)
            throw new TimeoutException("Локальный сервер не ответил вовремя.");
        await ready.Task;
    }

    private static string DecodeAlertField(string value)
    {
        try { return Encoding.UTF8.GetString(Convert.FromBase64String(value)); }
        catch { return ""; }
    }

    private void HandleBuffAlert(string payload)
    {
        if (closing || string.IsNullOrEmpty(payload)) return;
        try
        {
            string[] parts = payload.Split('|');
            if (parts.Length < 6) return;
            string kind = parts[0];
            string title = DecodeAlertField(parts[1]);
            string detail = DecodeAlertField(parts[2]);
            string name = DecodeAlertField(parts[3]);
            string timeText = DecodeAlertField(parts[4]);
            int displayMs = 3000;
            int.TryParse(parts[5], out displayMs);
            if (string.IsNullOrEmpty(title)) return;
            if (buffAlert == null || buffAlert.IsDisposed) buffAlert = new BuffAlertWindow();
            buffAlert.ShowAlert(kind, title, detail, name, timeText, displayMs);
        }
        catch (Exception error)
        {
            PortalLog.Write("buff alert failed: " + error.Message);
        }
    }

    private void HandleOverlaySignal(string signal)
    {
        if (closing || string.IsNullOrEmpty(signal)) return;
        if (signal == "loot-hide")
        {
            lootOverlayEnabled = false;
            lootOverlayEdit = false;
            lootOverlayX = null;
            lootOverlayY = null;
            lootOverlayOpacity = 0.94;
            lootOverlayRows = 5;
            lootOverlayCollapsed = false;
            pendingLootRows.Clear();
            if (lootOverlay != null) lootOverlay.HideSession();
            return;
        }
        if (signal.StartsWith("loot-show:", StringComparison.Ordinal))
        {
            string lootPayload = signal.Substring("loot-show:".Length).Trim();
            string[] lootParts = lootPayload.Split(':');
            string lootCorner = lootParts.Length > 0 && lootParts[0].Length > 0 ? lootParts[0] : "br";
            double lootScaleX = 1.0, lootScaleY = 1.0;
            double lootOpacity = 0.94;
            int lootRows = 5;
            bool lootEdit = false;
            bool lootCollapsed = false;
            int? lootX = null, lootY = null;
            for (int i = 1; i < lootParts.Length; i++)
            {
                if (lootParts[i] == "edit") lootEdit = true;
                else if (lootParts[i] == "collapsed") lootCollapsed = true;
                else if (lootParts[i].StartsWith("rows=", StringComparison.Ordinal))
                {
                    int parsedRows;
                    if (int.TryParse(lootParts[i].Substring(5), out parsedRows))
                        lootRows = Math.Max(1, Math.Min(5, parsedRows));
                }
                else if (lootParts[i].StartsWith("opacity=", StringComparison.Ordinal))
                {
                    double parsedOpacity;
                    if (double.TryParse(lootParts[i].Substring(8), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out parsedOpacity))
                        lootOpacity = Math.Round(Math.Max(0.2, Math.Min(1.0, parsedOpacity)), 2);
                }
                else if (lootParts[i].StartsWith("scale=", StringComparison.Ordinal))
                {
                    double parsed;
                    if (double.TryParse(lootParts[i].Substring(6), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out parsed))
                        lootScaleX = lootScaleY = Math.Max(0.5, Math.Min(2.0, parsed));
                }
                else if (lootParts[i].StartsWith("sx=", StringComparison.Ordinal))
                {
                    double parsed;
                    if (double.TryParse(lootParts[i].Substring(3), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out parsed))
                        lootScaleX = Math.Max(0.5, Math.Min(2.0, parsed));
                }
                else if (lootParts[i].StartsWith("sy=", StringComparison.Ordinal))
                {
                    double parsed;
                    if (double.TryParse(lootParts[i].Substring(3), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out parsed))
                        lootScaleY = Math.Max(0.5, Math.Min(2.0, parsed));
                }
                else
                {
                    int px = 0, py = 0;
                    if (i + 1 < lootParts.Length && int.TryParse(lootParts[i], out px) && int.TryParse(lootParts[i + 1], out py))
                    {
                        lootX = px;
                        lootY = py;
                        i++;
                    }
                }
            }
            lootOverlayEnabled = true;
            lootOverlayCorner = lootCorner;
            lootOverlayX = lootX;
            lootOverlayY = lootY;
            lootOverlayScaleX = lootScaleX;
            lootOverlayScaleY = lootScaleY;
            lootOverlayOpacity = lootOpacity;
            lootOverlayRows = lootRows;
            lootOverlayCollapsed = lootCollapsed;
            lootOverlayEdit = lootEdit;
            if (environment != null) ApplyLootConfigure(lootCorner, lootX, lootY, lootScaleX, lootScaleY, lootOpacity, lootRows, lootCollapsed, lootEdit);
            return;
        }
        if (signal == "hide")
        {
            pendingCorner = null;
            pendingX = null;
            pendingY = null;
            pendingMove = false;
            pendingHidden = false;
            pendingOpacity = 0.85;
            pendingScaleX = 1.0;
            pendingScaleY = 1.0;
            if (overlay != null) overlay.HideOverlay();
            return;
        }
        if (!signal.StartsWith("show:", StringComparison.Ordinal)) return;
        string payload = signal.Substring(5).Trim();
        string[] parts = payload.Split(':');
        string corner = parts.Length > 0 && parts[0].Length > 0 ? parts[0] : "tr";
        int x = 0, y = 0;
        bool hasPos = parts.Length >= 3 && int.TryParse(parts[1], out x) && int.TryParse(parts[2], out y);
        bool move = false, hidden = false;
        double scaleX = 1.0, scaleY = 1.0;
        double opacity = 0.85;
        for (int i = 3; i < parts.Length; i++)
        {
            if (parts[i] == "move") move = true;
            else if (parts[i] == "hidden") hidden = true;
            else if (parts[i].StartsWith("opacity=", StringComparison.Ordinal))
            {
                double parsedOpacity;
                if (double.TryParse(parts[i].Substring(8), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out parsedOpacity))
                    opacity = Math.Round(Math.Max(0.2, Math.Min(1.0, parsedOpacity)), 2);
            }
            else if (parts[i].StartsWith("scale=", StringComparison.Ordinal))
            {
                double parsed;
                if (double.TryParse(parts[i].Substring(6), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out parsed))
                    scaleX = scaleY = Math.Max(0.5, Math.Min(2.0, parsed));
            }
            else if (parts[i].StartsWith("sx=", StringComparison.Ordinal))
            {
                double parsed;
                if (double.TryParse(parts[i].Substring(3), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out parsed))
                    scaleX = Math.Max(0.5, Math.Min(2.0, parsed));
            }
            else if (parts[i].StartsWith("sy=", StringComparison.Ordinal))
            {
                double parsed;
                if (double.TryParse(parts[i].Substring(3), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out parsed))
                    scaleY = Math.Max(0.5, Math.Min(2.0, parsed));
            }
        }
        pendingCorner = corner;
        pendingX = hasPos ? x : (int?)null;
        pendingY = hasPos ? y : (int?)null;
        pendingMove = move;
        pendingHidden = hidden;
        pendingOpacity = opacity;
        pendingScaleX = scaleX;
        pendingScaleY = scaleY;
        if (environment != null) ShowOverlay(corner, pendingX, pendingY, move, hidden, scaleX, scaleY, opacity);
    }

    private void ShowOverlay(string corner, int? x, int? y, bool move, bool hidden, double scaleX, double scaleY, double opacity)
    {
        if (closing || environment == null) return;
        if (overlay == null || overlay.IsDisposed)
            overlay = new OverlayWindow(environment, this);
        overlay.ShowCorner(corner, x, y, move, hidden, scaleX, scaleY, opacity);
    }

    private void ApplyLootConfigure(string corner, int? x, int? y, double scaleX, double scaleY, double opacity, int rows, bool collapsed, bool edit)
    {
        if (closing || environment == null) return;
        if (lootOverlay == null || lootOverlay.IsDisposed)
            lootOverlay = new LootOverlayWindow(environment, this);
        lootOverlay.Configure(corner, x, y, scaleX, scaleY, opacity, rows, collapsed, edit);
    }

    private void HandleLootEvent(string json)
    {
        if (closing || string.IsNullOrEmpty(json) || !lootOverlayEnabled) return;
        if (!json.StartsWith("{", StringComparison.Ordinal)) return;
        if (environment == null)
        {
            if (pendingLootRows.Count >= 50) pendingLootRows.RemoveAt(0);
            pendingLootRows.Add(json);
            return;
        }
        if (lootOverlay == null || lootOverlay.IsDisposed)
        {
            lootOverlay = new LootOverlayWindow(environment, this);
            lootOverlay.Configure(lootOverlayCorner, lootOverlayX, lootOverlayY, lootOverlayScaleX, lootOverlayScaleY, lootOverlayOpacity, lootOverlayRows, lootOverlayCollapsed, lootOverlayEdit);
        }
        lootOverlay.PushLoot(json);
    }

    private static void OpenExternal(string uri)
    {
        try
        {
            Uri parsed;
            if (!Uri.TryCreate(uri, UriKind.Absolute, out parsed)) return;
            if (parsed.Scheme != Uri.UriSchemeHttp && parsed.Scheme != Uri.UriSchemeHttps) return;
            Process.Start(new ProcessStartInfo(parsed.AbsoluteUri) { UseShellExecute = true });
        }
        catch { }
    }

    private void StopServer()
    {
        if (server == null) return;
        try { if (!server.HasExited) server.Kill(); } catch { }
        try { server.Dispose(); } catch { }
        server = null;
    }
}

internal sealed class OverlayWindow : Form
{
    private readonly CoreWebView2Environment environment;
    private readonly Form appOwner;
    private readonly WebView2 web;
    private readonly System.Windows.Forms.Timer animTimer = new System.Windows.Forms.Timer();
    private readonly Stopwatch animClock = new Stopwatch();
    private readonly System.Windows.Forms.Timer hoverTimer = new System.Windows.Forms.Timer();
    private readonly System.Windows.Forms.Timer foregroundTimer = new System.Windows.Forms.Timer();
    private string corner = "tr";
    private int panelHeight = 170;
    private int? savedX;
    private int? savedY;
    private int postedX;
    private int postedY;
    private double animX;
    private double animY;
    private double targetX;
    private double targetY;
    private bool animating;
    private bool persistPending;
    private bool moveMode;
    private bool hidden;
    private bool hoverHot;
    private double opacityLevel = OpacityLevel;
    private double scaleX = 1.0;
    private double scaleY = 1.0;
    private double postedScaleX = 1.0;
    private double postedScaleY = 1.0;
    private bool resizing;
    private double resizeScaleX = 1.0;
    private double resizeScaleY = 1.0;
    private int resizeBaseHeight = 170;
    private float dpiScale = 1f;
    private bool initialized;
    private readonly object boundsGate = new object();
    private Rectangle boundsSnapshot;
    private volatile bool active;
    private OverlayForeground.Target foregroundTarget;
    private const int PanelWidth = 296;
    private const int Gap = 12;
    private const int HotspotWidth = 68;
    private const int HotspotHeight = 40;
    private const double MinScale = 0.5;
    private const double MaxScale = 2.0;
    private const double OpacityLevel = 0.85;
    private const double HiddenOpacityLevel = 0.1;
    private const double FollowTau = 0.038;
    private const string RenderHostClass = "Chrome_RenderWidgetHostHWND";
    private const int GwlExStyle = -20;
    private const int WsExTransparent = 0x00000020;
    private const int WmMouseActivate = 0x0021;
    private const uint SwpNoSize = 0x0001;
    private const uint SwpNoMove = 0x0002;
    private const uint SwpNoZOrder = 0x0004;
    private const uint SwpNoActivate = 0x0010;
    private const uint SwpFrameChanged = 0x0020;

    protected override bool ShowWithoutActivation { get { return true; } }

    protected override CreateParams CreateParams
    {
        get
        {
            CreateParams cp = base.CreateParams;
            cp.ExStyle |= 0x00000080 | 0x08000000;
            return cp;
        }
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == WmMouseActivate) { m.Result = (IntPtr)3; return; }
        base.WndProc(ref m);
    }

    public OverlayWindow(CoreWebView2Environment environment, Form appOwner)
    {
        this.environment = environment;
        this.appOwner = appOwner;
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        BackColor = Color.FromArgb(13, 17, 23);
        Opacity = OpacityLevel;
        Size = new Size(PanelWidth, panelHeight);
        web = new WebView2 { Dock = DockStyle.Fill };
        Controls.Add(web);
        animTimer.Interval = 15;
        animTimer.Tick += delegate { OnAnimTick(); };
        hoverTimer.Interval = 150;
        hoverTimer.Tick += delegate { OnHoverTick(); };
        foregroundTimer.Interval = 200;
        foregroundTimer.Tick += delegate { OnForegroundTick(); };
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        ApplyClickThrough(!moveMode && !hoverHot);
    }

    public void ShowCorner(string nextCorner, int? x, int? y, bool move, bool hidden, double nextScaleX, double nextScaleY, double nextOpacity)
    {
        corner = string.IsNullOrEmpty(nextCorner) ? "tr" : nextCorner;
        moveMode = move;
        this.hidden = hidden;
        opacityLevel = Math.Round(Math.Max(0.2, Math.Min(1.0, nextOpacity)), 2);
        if (!resizing)
        {
            scaleX = Math.Round(Math.Max(MinScale, Math.Min(MaxScale, nextScaleX)), 2);
            scaleY = Math.Round(Math.Max(MinScale, Math.Min(MaxScale, nextScaleY)), 2);
            postedScaleX = scaleX;
            postedScaleY = scaleY;
        }
        ApplyZoom();
        if (animating)
        {
            savedX = null;
            savedY = null;
        }
        else
        {
            savedX = x;
            savedY = y;
        }
        Place();
        active = true;
        if (!foregroundTimer.Enabled) foregroundTimer.Start();
        UpdateForegroundVisibility(true);
        PostScale();
    }

    private void OnForegroundTick()
    {
        if (IsDisposed || !active) return;
        UpdateForegroundVisibility(false);
    }

    private void UpdateForegroundVisibility(bool force)
    {
        if (IsDisposed) return;
        OverlayForeground.Target target = OverlayForeground.Current(moveMode);
        if (!force && target == foregroundTarget) return;
        foregroundTarget = target;
        if (target != OverlayForeground.Target.None)
        {
            bool overApp = target == OverlayForeground.Target.App;
            OverlayForeground.ApplyLayer(this, appOwner, overApp);
            if (!Visible) Show();
            OverlayForeground.ApplyLayer(this, appOwner, overApp);
            hoverHot = !moveMode && CursorOverToggle();
            SyncClickThrough();
            ApplyOpacity();
            hoverTimer.Start();
            if (!initialized)
            {
                initialized = true;
                BeginInit();
            }
        }
        else
        {
            hoverHot = false;
            hoverTimer.Stop();
            StopAnimation();
            ApplyClickThrough(true);
            if (Visible) Hide();
        }
    }

    public void OnAppActivated()
    {
        if (IsDisposed || !active) return;
        UpdateForegroundVisibility(true);
    }

    private void ApplyOpacity()
    {
        double next = hidden && !moveMode && !hoverHot
            ? HiddenOpacityLevel
            : (moveMode || hoverHot ? Math.Max(OpacityLevel, opacityLevel) : opacityLevel);
        if (Math.Abs(Opacity - next) > 0.001) Opacity = next;
    }

    private void ApplyZoom()
    {
        if (IsDisposed) return;
        try
        {
            if (web.CoreWebView2 != null && Math.Abs(web.ZoomFactor - 1.0) > 0.001) web.ZoomFactor = 1.0;
        }
        catch { }
    }

    private void PostScale()
    {
        if (IsDisposed) return;
        try
        {
            CoreWebView2 core = web.CoreWebView2;
            if (core != null)
                core.PostWebMessageAsString("s:" + scaleX.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture)
                    + ":" + scaleY.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture));
        }
        catch { }
    }

    public void HideOverlay()
    {
        active = false;
        moveMode = false;
        resizing = false;
        hoverHot = false;
        hoverTimer.Stop();
        foregroundTimer.Stop();
        StopAnimation();
        ApplyClickThrough(true);
        if (!IsDisposed && Visible) Hide();
    }

    public bool IsActive { get { return active; } }

    public Rectangle BoundsSnapshot
    {
        get { lock (boundsGate) { return boundsSnapshot; } }
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        active = false;
        hoverTimer.Stop();
        foregroundTimer.Stop();
        animTimer.Stop();
        base.OnFormClosed(e);
    }

    private async void BeginInit()
    {
        try
        {
            await web.EnsureCoreWebView2Async(environment);
            if (IsDisposed) return;
            CoreWebView2 core = web.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            ApplyZoom();
            core.WebMessageReceived += OnMessage;
            core.NavigationCompleted += delegate(object sender, CoreWebView2NavigationCompletedEventArgs args)
            {
                ApplyZoom();
                SyncClickThrough();
                PostScale();
                if (!args.IsSuccess) PortalLog.Write("overlay navigation failed " + args.WebErrorStatus);
            };
            core.ProcessFailed += delegate(object sender, CoreWebView2ProcessFailedEventArgs args)
            {
                PortalLog.Write("overlay process failed " + args.ProcessFailedKind);
                if (IsDisposed) return;
                try { BeginInvoke((Action)delegate { if (!IsDisposed) core.Reload(); }); } catch { }
            };
            SyncClickThrough();
            core.Navigate("http://127.0.0.1:4179/overlay");
        }
        catch (Exception error)
        {
            PortalLog.Write("overlay init failed " + error.Message);
            initialized = false;
            if (IsDisposed || !active) return;
            System.Windows.Forms.Timer retry = new System.Windows.Forms.Timer();
            retry.Interval = 1500;
            retry.Tick += delegate
            {
                retry.Stop();
                retry.Dispose();
                if (IsDisposed || !active || initialized) return;
                initialized = true;
                BeginInit();
            };
            retry.Start();
        }
    }

    private void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        string text = null;
        try { text = e.TryGetWebMessageAsString(); } catch { }
        if (text == null) return;
        if (text.StartsWith("h:", StringComparison.Ordinal))
        {
            int height;
            if (!int.TryParse(text.Substring(2), out height)) return;
            int next = Math.Max(40, Math.Min(720, height));
            if (next == panelHeight) return;
            panelHeight = next;
            Place();
            return;
        }
        if (text.StartsWith("r:", StringComparison.Ordinal))
        {
            string resizePayload = text.Substring(2);
            if (resizePayload == "end")
            {
                EndResize();
                return;
            }
            string[] resizeParts = resizePayload.Split(':');
            int rdx, rdy;
            if (resizeParts.Length == 2 && int.TryParse(resizeParts[0], out rdx) && int.TryParse(resizeParts[1], out rdy)) ResizeBy(rdx, rdy);
            return;
        }
        if (!text.StartsWith("d:", StringComparison.Ordinal)) return;
        string payload = text.Substring(2);
        if (payload == "end")
        {
            EndDrag();
            return;
        }
        string[] parts = payload.Split(':');
        int dx, dy;
        if (parts.Length == 2 && int.TryParse(parts[0], out dx) && int.TryParse(parts[1], out dy)) Drag(dx, dy);
    }

    private void ApplyClickThrough(bool passThrough)
    {
        if (IsDisposed || !IsHandleCreated) return;
        SetClickThroughFlag(Handle, passThrough);
        NativeInput.EnumChildWindows(Handle, delegate(IntPtr child, IntPtr param)
        {
            // Clearing WS_EX_TRANSPARENT on the legacy render-host window blanks WebView2 content, so it stays transparent.
            SetClickThroughFlag(child, passThrough || IsRenderHost(child));
            return true;
        }, IntPtr.Zero);
        NativeInput.SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, SwpNoMove | SwpNoSize | SwpNoZOrder | SwpNoActivate | SwpFrameChanged);
    }

    private static bool IsRenderHost(IntPtr window)
    {
        StringBuilder name = new StringBuilder(64);
        NativeInput.GetClassName(window, name, name.Capacity);
        return name.ToString() == RenderHostClass;
    }

    private static void SetClickThroughFlag(IntPtr window, bool passThrough)
    {
        int style = NativeInput.GetWindowLongPtr(window, GwlExStyle);
        int next = passThrough ? (style | WsExTransparent) : (style & ~WsExTransparent);
        if (next != style) NativeInput.SetWindowLongPtr(window, GwlExStyle, next);
    }

    private void SyncClickThrough()
    {
        ApplyClickThrough(!moveMode && !hoverHot);
    }

    private bool CursorOverToggle()
    {
        if (!Visible) return false;
        NativeInput.POINT point;
        if (!NativeInput.GetCursorPos(out point)) return false;
        int width = (int)Math.Round(HotspotWidth * scaleX * dpiScale);
        int height = (int)Math.Round(HotspotHeight * scaleY * dpiScale);
        Rectangle bounds = Bounds;
        return point.X >= bounds.Right - width && point.X < bounds.Right && point.Y >= bounds.Top && point.Y < bounds.Top + height;
    }

    private void OnHoverTick()
    {
        if (!active || moveMode || IsDisposed || !Visible) return;
        bool hot = CursorOverToggle();
        if (hot == hoverHot) return;
        hoverHot = hot;
        ApplyClickThrough(!hot);
        ApplyOpacity();
    }

    private void StopAnimation()
    {
        animating = false;
        animTimer.Stop();
        animClock.Stop();
    }

    private void Drag(int dx, int dy)
    {
        if (!moveMode) return;
        float scale = Scale();
        if (!animating)
        {
            animX = Bounds.X;
            animY = Bounds.Y;
            targetX = animX;
            targetY = animY;
        }
        targetX += dx * scale;
        targetY += dy * scale;
        ClampTarget();
        persistPending = true;
        if (!animating)
        {
            animating = true;
            animClock.Restart();
            animTimer.Start();
        }
    }

    private void ClampTarget()
    {
        Rectangle area = Screen.PrimaryScreen.WorkingArea;
        Size size = Bounds.Size;
        targetX = Math.Max(area.Left, Math.Min(area.Right - size.Width, targetX));
        targetY = Math.Max(area.Top, Math.Min(area.Bottom - size.Height, targetY));
    }

    private void OnAnimTick()
    {
        if (!animating || IsDisposed) { StopAnimation(); return; }
        double elapsed = animClock.Elapsed.TotalSeconds;
        animClock.Restart();
        if (elapsed <= 0) elapsed = 0.015;
        if (elapsed > 0.1) elapsed = 0.1;
        double k = 1.0 - Math.Exp(-elapsed / FollowTau);
        double nx = animX + (targetX - animX) * k;
        double ny = animY + (targetY - animY) * k;
        bool done = Math.Abs(targetX - nx) < 0.6 && Math.Abs(targetY - ny) < 0.6;
        if (done) { nx = targetX; ny = targetY; }
        animX = nx;
        animY = ny;
        MoveWindowTo((int)Math.Round(nx), (int)Math.Round(ny));
        if (done)
        {
            StopAnimation();
            if (persistPending) { persistPending = false; PersistPosition(); }
        }
    }

    private void MoveWindowTo(int x, int y)
    {
        if (IsDisposed) return;
        Size size = Bounds.Size;
        if (Bounds.X == x && Bounds.Y == y) return;
        NativeInput.SetWindowPos(Handle, IntPtr.Zero, x, y, 0, 0, SwpNoSize | SwpNoZOrder | SwpNoActivate);
        lock (boundsGate) { boundsSnapshot = new Rectangle(x, y, size.Width, size.Height); }
    }

    private void EndDrag()
    {
        if (!persistPending || animating) return;
        persistPending = false;
        PersistPosition();
    }

    private void ResizeBy(int dx, int dy)
    {
        if (!moveMode || IsDisposed) return;
        if (!resizing)
        {
            if (animating)
            {
                savedX = (int)Math.Round(targetX);
                savedY = (int)Math.Round(targetY);
                persistPending = true;
            }
            StopAnimation();
            resizing = true;
            resizeScaleX = scaleX;
            resizeScaleY = scaleY;
            resizeBaseHeight = Math.Max(40, panelHeight);
            animX = Bounds.X;
            animY = Bounds.Y;
            targetX = animX;
            targetY = animY;
            savedX = Bounds.X;
            savedY = Bounds.Y;
            if (persistPending)
            {
                persistPending = false;
                PersistPosition();
            }
        }
        Rectangle area = Screen.PrimaryScreen.WorkingArea;
        float dpi = Scale();
        dpiScale = dpi;
        int x = (int)Math.Round(targetX);
        int y = (int)Math.Round(targetY);
        double limitX = Math.Max(MinScale, Math.Min(MaxScale, (area.Right - x) / (dpi * PanelWidth)));
        double limitY = Math.Max(MinScale, Math.Min(MaxScale, (area.Bottom - y) / (dpi * resizeBaseHeight)));
        resizeScaleX = Math.Max(MinScale, Math.Min(limitX, resizeScaleX + dx / (double)PanelWidth));
        resizeScaleY = Math.Max(MinScale, Math.Min(limitY, resizeScaleY + dy / (double)resizeBaseHeight));
        scaleX = Math.Round(resizeScaleX, 2);
        scaleY = Math.Round(resizeScaleY, 2);
        int width = Math.Max(1, (int)Math.Round(PanelWidth * scaleX * dpi));
        int height = Math.Max(1, (int)Math.Round(resizeBaseHeight * scaleY * dpi));
        Rectangle next = new Rectangle(x, y, width, height);
        Bounds = next;
        lock (boundsGate) { boundsSnapshot = next; }
        PostScale();
    }

    private void EndResize()
    {
        if (!resizing) return;
        resizing = false;
        scaleX = Math.Round(Math.Max(MinScale, Math.Min(MaxScale, resizeScaleX)), 2);
        scaleY = Math.Round(Math.Max(MinScale, Math.Min(MaxScale, resizeScaleY)), 2);
        if (IsDisposed) return;
        int width = Math.Max(1, (int)Math.Round(PanelWidth * scaleX * dpiScale));
        int height = Math.Max(1, (int)Math.Round(Math.Max(40, panelHeight) * scaleY * dpiScale));
        Rectangle current = Bounds;
        Bounds = new Rectangle(current.X, current.Y, width, height);
        lock (boundsGate) { boundsSnapshot = Bounds; }
        PersistScale();
        PostScale();
    }

    private void PersistScale()
    {
        double sx = Math.Round(scaleX, 2);
        double sy = Math.Round(scaleY, 2);
        if (Math.Abs(sx - postedScaleX) < 0.0001 && Math.Abs(sy - postedScaleY) < 0.0001) return;
        postedScaleX = sx;
        postedScaleY = sy;
        string body = "{\"scaleX\":" + sx.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture)
            + ",\"scaleY\":" + sy.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture) + "}";
        Task.Run(delegate
        {
            try
            {
                var request = System.Net.WebRequest.Create("http://127.0.0.1:" + AtlasWindow.Port + "/api/overlay/config");
                request.Method = "POST";
                request.ContentType = "application/json";
                request.Timeout = 2000;
                byte[] data = Encoding.UTF8.GetBytes(body);
                request.ContentLength = data.Length;
                using (Stream stream = request.GetRequestStream()) stream.Write(data, 0, data.Length);
                using (var response = request.GetResponse()) { }
            }
            catch { }
        });
    }

    private void PersistPosition()
    {
        int x = (int)Math.Round(targetX);
        int y = (int)Math.Round(targetY);
        savedX = x;
        savedY = y;
        if (x == postedX && y == postedY) return;
        postedX = x;
        postedY = y;
        string body = "{\"x\":" + x + ",\"y\":" + y + "}";
        Task.Run(delegate
        {
            try
            {
                var request = System.Net.WebRequest.Create("http://127.0.0.1:" + AtlasWindow.Port + "/api/overlay/config");
                request.Method = "POST";
                request.ContentType = "application/json";
                request.Timeout = 2000;
                byte[] data = Encoding.UTF8.GetBytes(body);
                request.ContentLength = data.Length;
                using (Stream stream = request.GetRequestStream()) stream.Write(data, 0, data.Length);
                using (var response = request.GetResponse()) { }
            }
            catch { }
        });
    }

    private static float Scale()
    {
        using (Graphics graphics = Graphics.FromHwnd(IntPtr.Zero))
        {
            float scale = graphics.DpiX / 96f;
            return scale > 0f ? scale : 1f;
        }
    }

    private void Place()
    {
        bool settle = false;
        if (animating)
        {
            savedX = (int)Math.Round(targetX);
            savedY = (int)Math.Round(targetY);
            persistPending = true;
            settle = true;
        }
        StopAnimation();
        Rectangle area = Screen.PrimaryScreen.WorkingArea;
        float scale = Scale();
        dpiScale = scale;
        int width = (int)Math.Round(PanelWidth * scaleX * scale);
        int height = (int)Math.Round(panelHeight * scaleY * scale);
        int gap = (int)Math.Round(Gap * scale);
        int x, y;
        if (savedX.HasValue && savedY.HasValue)
        {
            x = Math.Max(area.Left, Math.Min(area.Right - width, savedX.Value));
            y = Math.Max(area.Top, Math.Min(area.Bottom - height, savedY.Value));
        }
        else
        {
            x = corner.EndsWith("l", StringComparison.Ordinal) ? area.Left + gap : area.Right - width - gap;
            y = corner.StartsWith("b", StringComparison.Ordinal) ? area.Bottom - height - gap : area.Top + gap;
        }
        Bounds = new Rectangle(x, y, width, height);
        lock (boundsGate) { boundsSnapshot = Bounds; }
        if (settle && persistPending)
        {
            persistPending = false;
            PersistPosition();
        }
    }
}

internal sealed class LootOverlayWindow : Form
{
    private readonly CoreWebView2Environment environment;
    private readonly Form appOwner;
    private readonly WebView2 web;
    private readonly System.Windows.Forms.Timer hideTimer = new System.Windows.Forms.Timer();
    private readonly System.Windows.Forms.Timer guardTimer = new System.Windows.Forms.Timer();
    private readonly System.Windows.Forms.Timer retryTimer = new System.Windows.Forms.Timer();
    private readonly System.Windows.Forms.Timer animTimer = new System.Windows.Forms.Timer();
    private readonly System.Windows.Forms.Timer foregroundTimer = new System.Windows.Forms.Timer();
    private readonly Stopwatch animClock = new Stopwatch();
    private readonly List<string> queue = new List<string>();
    private string corner = "br";
    private int? savedX;
    private int? savedY;
    private int postedX = int.MinValue;
    private int postedY = int.MinValue;
    private double animX;
    private double animY;
    private double targetX;
    private double targetY;
    private bool animating;
    private bool persistPending;
    private double scaleX = 1.0;
    private double scaleY = 1.0;
    private double postedScaleX = 1.0;
    private double postedScaleY = 1.0;
    private double activeOpacity = VisibleOpacity;
    private int rows = 5;
    private bool collapsed;
    private bool editMode;
    private bool resizing;
    private double resizeScaleX = 1.0;
    private double resizeScaleY = 1.0;
    private int resizeBaseHeight = 110;
    private int panelHeight = 110;
    private float dpiScale = 1f;
    private bool initialized;
    private bool pageReady;
    private bool active;
    private bool lootVisible;
    private bool closingForm;
    private OverlayForeground.Target foregroundTarget = OverlayForeground.Target.Game;
    private const int PanelWidth = 320;
    private const int Gap = 12;
    private const int HideDelayMs = 3000;
    private const double MinScale = 0.5;
    private const double MaxScale = 2.0;
    private const double VisibleOpacity = 0.94;
    private const double WarmOpacity = 0.01;
    private const double FollowTau = 0.038;
    private const string RenderHostClass = "Chrome_RenderWidgetHostHWND";
    private const int GwlExStyle = -20;
    private const int WsExTransparent = 0x00000020;
    private const int WmNcHitTest = 0x0084;
    private const int WmMouseActivate = 0x0021;
    private const uint SwpNoSize = 0x0001;
    private const uint SwpNoMove = 0x0002;
    private const uint SwpNoZOrder = 0x0004;
    private const uint SwpNoActivate = 0x0010;
    private const uint SwpFrameChanged = 0x0020;

    protected override bool ShowWithoutActivation { get { return true; } }

    protected override CreateParams CreateParams
    {
        get
        {
            CreateParams cp = base.CreateParams;
            cp.ExStyle |= 0x00000080 | 0x08000000;
            return cp;
        }
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == WmNcHitTest) { m.Result = (IntPtr)(-1); return; }
        if (m.Msg == WmMouseActivate) { m.Result = (IntPtr)3; return; }
        base.WndProc(ref m);
    }

    public LootOverlayWindow(CoreWebView2Environment environment, Form appOwner)
    {
        this.environment = environment;
        this.appOwner = appOwner;
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        BackColor = Color.FromArgb(21, 16, 28);
        Opacity = 0;
        Size = new Size(PanelWidth, panelHeight);
        web = new WebView2 { Dock = DockStyle.Fill };
        Controls.Add(web);
        hideTimer.Interval = HideDelayMs;
        hideTimer.Tick += delegate { OnHideTick(); };
        guardTimer.Interval = 2000;
        guardTimer.Tick += delegate { if (!IsDisposed && Visible) ApplyPassThrough(false, !editMode); };
        retryTimer.Interval = 1500;
        retryTimer.Tick += delegate { OnRetryTick(); };
        animTimer.Interval = 15;
        animTimer.Tick += delegate { OnAnimTick(); };
        foregroundTimer.Interval = 200;
        foregroundTimer.Tick += delegate { OnForegroundTick(); };
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        ApplyPassThrough(true, !editMode);
    }

    protected override void OnShown(EventArgs e)
    {
        base.OnShown(e);
        ApplyPassThrough(true, !editMode);
    }

    public void Configure(string nextCorner, int? x, int? y, double nextScaleX, double nextScaleY, double nextOpacity, int nextRows, bool nextCollapsed, bool edit)
    {
        if (IsDisposed || closingForm) return;
        string next = string.IsNullOrEmpty(nextCorner) ? "br" : nextCorner;
        bool cornerChanged = next != corner;
        bool editChanged = edit != editMode;
        double clampedOpacity = Math.Round(Math.Max(0.2, Math.Min(1.0, nextOpacity)), 2);
        int clampedRows = Math.Max(1, Math.Min(5, nextRows));
        bool optionsChanged = nextCollapsed != collapsed || clampedRows != rows || Math.Abs(clampedOpacity - activeOpacity) > 0.0001;
        int? prevX = savedX;
        int? prevY = savedY;
        corner = next;
        if (animating)
        {
            savedX = null;
            savedY = null;
        }
        else
        {
            savedX = x;
            savedY = y;
            if (x.HasValue && y.HasValue)
            {
                postedX = x.Value;
                postedY = y.Value;
            }
            else
            {
                postedX = int.MinValue;
                postedY = int.MinValue;
            }
        }
        bool positionChanged = savedX != prevX || savedY != prevY;
        if (!resizing)
        {
            scaleX = Math.Round(Math.Max(MinScale, Math.Min(MaxScale, nextScaleX)), 2);
            scaleY = Math.Round(Math.Max(MinScale, Math.Min(MaxScale, nextScaleY)), 2);
            postedScaleX = scaleX;
            postedScaleY = scaleY;
        }
        editMode = edit;
        activeOpacity = clampedOpacity;
        rows = clampedRows;
        collapsed = nextCollapsed;
        active = true;
        ApplyZoom();
        if (editMode)
        {
            EnterEdit();
        }
        else
        {
            if (resizing)
            {
                resizing = false;
                scaleX = Math.Round(Math.Max(MinScale, Math.Min(MaxScale, resizeScaleX)), 2);
                scaleY = Math.Round(Math.Max(MinScale, Math.Min(MaxScale, resizeScaleY)), 2);
                PersistScale();
            }
            Place();
            if (lootVisible)
            {
                ShowLoot();
                if (!hideTimer.Enabled) hideTimer.Start();
            }
            else
            {
                EnsureWarm();
                if (Visible && Math.Abs(Opacity - WarmOpacity) > 0.001) Opacity = WarmOpacity;
                ApplyPassThrough(true, true);
            }
        }
        if (pageReady && (editChanged || cornerChanged || positionChanged || optionsChanged || editMode)) PostEdit(editMode);
        PostScale();
        if (!guardTimer.Enabled) guardTimer.Start();
        if (!foregroundTimer.Enabled) foregroundTimer.Start();
    }

    private void OnForegroundTick()
    {
        if (IsDisposed || closingForm || !active) return;
        OverlayForeground.Target target = OverlayForeground.Current(editMode);
        if (target == foregroundTarget) return;
        foregroundTarget = target;
        if (target == OverlayForeground.Target.None)
        {
            if (Visible) Hide();
            if (Math.Abs(Opacity) > 0.001) Opacity = 0;
            ApplyPassThrough(false, true);
            return;
        }
        OverlayForeground.ApplyLayer(this, appOwner, target == OverlayForeground.Target.App);
        if (editMode) EnterEdit();
        else if (lootVisible) ShowLoot();
        else EnsureWarm();
    }

    public void OnAppActivated()
    {
        if (IsDisposed || closingForm || !active) return;
        OnForegroundTick();
    }

    private bool ForegroundAllowed()
    {
        OverlayForeground.Target target = OverlayForeground.Current(editMode);
        foregroundTarget = target;
        if (target == OverlayForeground.Target.None) return false;
        OverlayForeground.ApplyLayer(this, appOwner, target == OverlayForeground.Target.App);
        return true;
    }

    private void EnterEdit()
    {
        if (!active || IsDisposed || closingForm) return;
        OverlayForeground.Target target = OverlayForeground.Current(true);
        foregroundTarget = target;
        OverlayForeground.ApplyLayer(this, appOwner, target == OverlayForeground.Target.App);
        hideTimer.Stop();
        if (!initialized)
        {
            initialized = true;
            BeginInit();
        }
        Place();
        if (!Visible) Show();
        OverlayForeground.ApplyLayer(this, appOwner, target == OverlayForeground.Target.App);
        if (Math.Abs(Opacity - BrightOpacity()) > 0.001) Opacity = BrightOpacity();
        ApplyPassThrough(true, false);
    }

    private double BrightOpacity()
    {
        return Math.Max(VisibleOpacity, activeOpacity);
    }

    public void PushLoot(string rowJson)
    {
        if (IsDisposed || closingForm || !active || string.IsNullOrEmpty(rowJson)) return;
        if (!rowJson.StartsWith("{", StringComparison.Ordinal)) return;
        if (!editMode)
        {
            hideTimer.Stop();
            hideTimer.Start();
        }
        EnsureWarm();
        if (!pageReady)
        {
            if (queue.Count >= 50) queue.RemoveAt(0);
            queue.Add(rowJson);
            return;
        }
        ShowLoot();
        if (queue.Count > 0)
        {
            int pending = queue.Count;
            for (int i = 0; i < pending; i++) PostLoot(queue[i]);
            queue.Clear();
        }
        PostLoot(rowJson);
    }

    private void NoteLootActivity()
    {
        if (IsDisposed || closingForm || !active) return;
        if (!editMode)
        {
            hideTimer.Stop();
            hideTimer.Start();
        }
        EnsureWarm();
        ShowLoot();
    }

    public void HideSession()
    {
        active = false;
        editMode = false;
        collapsed = false;
        resizing = false;
        persistPending = false;
        savedX = null;
        savedY = null;
        postedX = int.MinValue;
        postedY = int.MinValue;
        StopAnimation();
        if (closingForm) return;
        hideTimer.Stop();
        retryTimer.Stop();
        guardTimer.Stop();
        foregroundTimer.Stop();
        foregroundTarget = OverlayForeground.Target.Game;
        lootVisible = false;
        queue.Clear();
        if (IsDisposed) return;
        PostClear();
        PostEdit(false);
        if (IsHandleCreated) ApplyPassThrough(true, true);
        if (Visible) Hide();
        Opacity = 0;
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        closingForm = true;
        active = false;
        editMode = false;
        resizing = false;
        persistPending = false;
        hideTimer.Stop();
        guardTimer.Stop();
        foregroundTimer.Stop();
        retryTimer.Stop();
        animTimer.Stop();
        hideTimer.Dispose();
        guardTimer.Dispose();
        foregroundTimer.Dispose();
        retryTimer.Dispose();
        animTimer.Dispose();
        queue.Clear();
        base.OnFormClosed(e);
    }

    private void EnsureWarm()
    {
        if (!active || IsDisposed || closingForm) return;
        if (!initialized)
        {
            initialized = true;
            BeginInit();
        }
        if (!ForegroundAllowed())
        {
            if (Visible) Hide();
            return;
        }
        if (!Visible)
        {
            Place();
            Opacity = WarmOpacity;
            Show();
            ApplyPassThrough(true, !editMode);
        }
    }

    private async void BeginInit()
    {
        try
        {
            await web.EnsureCoreWebView2Async(environment);
            if (IsDisposed || closingForm) return;
            CoreWebView2 core = web.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            ApplyZoom();
            core.WebMessageReceived += OnMessage;
            core.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs args) { pageReady = false; };
            core.NavigationCompleted += OnNavigationCompleted;
            core.ProcessFailed += delegate(object sender, CoreWebView2ProcessFailedEventArgs args)
            {
                PortalLog.Write("loot overlay process failed " + args.ProcessFailedKind);
                pageReady = false;
                if (IsDisposed || closingForm) return;
                try { BeginInvoke((Action)delegate { if (!IsDisposed && active) core.Reload(); }); } catch { }
            };
            ApplyPassThrough(true, !editMode);
            core.Navigate("http://127.0.0.1:4179/loot-overlay");
        }
        catch (Exception error)
        {
            PortalLog.Write("loot overlay init failed " + error.Message);
            initialized = false;
            pageReady = false;
            if (IsDisposed || closingForm || !active) return;
            retryTimer.Stop();
            retryTimer.Start();
        }
    }

    private void OnNavigationCompleted(object sender, CoreWebView2NavigationCompletedEventArgs args)
    {
        if (IsDisposed || closingForm) return;
        ApplyPassThrough(true, !editMode);
        if (!args.IsSuccess)
        {
            pageReady = false;
            PortalLog.Write("loot overlay navigation failed " + args.WebErrorStatus);
            if (active) { retryTimer.Stop(); retryTimer.Start(); }
            return;
        }
        pageReady = true;
        ApplyZoom();
        ApplyPassThrough(true, !editMode);
        PostScale();
        PostEdit(editMode);
        if (editMode && active)
        {
            ForegroundAllowed();
            if (!Visible) Show();
            if (Math.Abs(Opacity - BrightOpacity()) > 0.001) Opacity = BrightOpacity();
            ApplyPassThrough(true, false);
        }
        if (queue.Count > 0)
        {
            ShowLoot();
            int pending = queue.Count;
            for (int i = 0; i < pending; i++) PostLoot(queue[i]);
            queue.Clear();
        }
        else if (!lootVisible && !active && Visible)
        {
            Hide();
            Opacity = 0;
        }
    }

    private void OnRetryTick()
    {
        retryTimer.Stop();
        if (IsDisposed || closingForm || !active) return;
        if (!initialized)
        {
            initialized = true;
            BeginInit();
            return;
        }
        try
        {
            CoreWebView2 core = web.CoreWebView2;
            if (core != null) core.Reload();
            else { initialized = true; BeginInit(); }
        }
        catch { }
    }

    private void OnHideTick()
    {
        hideTimer.Stop();
        if (IsDisposed || closingForm || editMode) return;
        lootVisible = false;
        queue.Clear();
        PostClear();
        if (Visible) Hide();
        Opacity = 0;
        ApplyPassThrough(false, true);
    }

    private void ShowLoot()
    {
        if (IsDisposed || closingForm) return;
        lootVisible = true;
        Place();
        if (!ForegroundAllowed())
        {
            if (Visible) Hide();
            if (Math.Abs(Opacity) > 0.001) Opacity = 0;
            return;
        }
        if (!Visible) Show();
        double targetOpacity = editMode ? BrightOpacity() : activeOpacity;
        if (Math.Abs(Opacity - targetOpacity) > 0.001) Opacity = targetOpacity;
        ApplyPassThrough(true, !editMode);
    }

    private void ApplyZoom()
    {
        if (IsDisposed) return;
        try
        {
            if (web.CoreWebView2 != null && Math.Abs(web.ZoomFactor - 1.0) > 0.001) web.ZoomFactor = 1.0;
        }
        catch { }
    }

    private void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        string text = null;
        try { text = e.TryGetWebMessageAsString(); } catch { }
        if (text == null) return;
        if (text == "loot-active")
        {
            NoteLootActivity();
            return;
        }
        if (text.StartsWith("h:", StringComparison.Ordinal))
        {
            int height;
            if (!int.TryParse(text.Substring(2), out height)) return;
            int next = Math.Max(40, Math.Min(620, height));
            if (next == panelHeight) return;
            panelHeight = next;
            if (IsDisposed) return;
            Place();
            ApplyPassThrough(true, !editMode);
            return;
        }
        if (text.StartsWith("r:", StringComparison.Ordinal))
        {
            string payload = text.Substring(2);
            if (payload == "end")
            {
                EndResize();
                return;
            }
            string[] parts = payload.Split(':');
            int dx, dy;
            if (parts.Length == 2 && int.TryParse(parts[0], out dx) && int.TryParse(parts[1], out dy)) ResizeLoot(dx, dy);
            return;
        }
        if (!text.StartsWith("d:", StringComparison.Ordinal)) return;
        string dragPayload = text.Substring(2);
        if (dragPayload == "end")
        {
            EndDrag();
            return;
        }
        string[] dragParts = dragPayload.Split(':');
        int ddx, ddy;
        if (dragParts.Length == 2 && int.TryParse(dragParts[0], out ddx) && int.TryParse(dragParts[1], out ddy)) DragLoot(ddx, ddy);
    }

    private void StopAnimation()
    {
        animating = false;
        animTimer.Stop();
        animClock.Stop();
    }

    private void DragLoot(int dx, int dy)
    {
        if (!editMode || resizing || IsDisposed || closingForm) return;
        float scale = LootScale();
        if (!animating)
        {
            animX = Bounds.X;
            animY = Bounds.Y;
            targetX = animX;
            targetY = animY;
        }
        targetX += dx * scale;
        targetY += dy * scale;
        ClampTarget();
        persistPending = true;
        if (!animating)
        {
            animating = true;
            animClock.Restart();
            animTimer.Start();
        }
    }

    private void ClampTarget()
    {
        Rectangle area = Screen.PrimaryScreen.WorkingArea;
        Size size = Bounds.Size;
        targetX = Math.Max(area.Left, Math.Min(area.Right - size.Width, targetX));
        targetY = Math.Max(area.Top, Math.Min(area.Bottom - size.Height, targetY));
    }

    private void OnAnimTick()
    {
        if (!animating || IsDisposed) { StopAnimation(); return; }
        double elapsed = animClock.Elapsed.TotalSeconds;
        animClock.Restart();
        if (elapsed <= 0) elapsed = 0.015;
        if (elapsed > 0.1) elapsed = 0.1;
        double k = 1.0 - Math.Exp(-elapsed / FollowTau);
        double nx = animX + (targetX - animX) * k;
        double ny = animY + (targetY - animY) * k;
        bool done = Math.Abs(targetX - nx) < 0.6 && Math.Abs(targetY - ny) < 0.6;
        if (done) { nx = targetX; ny = targetY; }
        animX = nx;
        animY = ny;
        MoveWindowTo((int)Math.Round(nx), (int)Math.Round(ny));
        if (done)
        {
            StopAnimation();
            if (persistPending) { persistPending = false; PersistLootPosition(); }
        }
    }

    private void MoveWindowTo(int x, int y)
    {
        if (IsDisposed) return;
        if (Bounds.X == x && Bounds.Y == y) return;
        NativeInput.SetWindowPos(Handle, IntPtr.Zero, x, y, 0, 0, SwpNoSize | SwpNoZOrder | SwpNoActivate);
    }

    private void EndDrag()
    {
        if (!persistPending || animating) return;
        persistPending = false;
        PersistLootPosition();
    }

    private void PersistLootPosition()
    {
        int x = (int)Math.Round(targetX);
        int y = (int)Math.Round(targetY);
        savedX = x;
        savedY = y;
        if (x == postedX && y == postedY) return;
        postedX = x;
        postedY = y;
        string body = "{\"loot\":{\"x\":" + x + ",\"y\":" + y + "}}";
        Task.Run(delegate
        {
            try
            {
                var request = System.Net.WebRequest.Create("http://127.0.0.1:" + AtlasWindow.Port + "/api/overlay/config");
                request.Method = "POST";
                request.ContentType = "application/json";
                request.Timeout = 2000;
                byte[] data = Encoding.UTF8.GetBytes(body);
                request.ContentLength = data.Length;
                using (Stream stream = request.GetRequestStream()) stream.Write(data, 0, data.Length);
                using (var response = request.GetResponse()) { }
            }
            catch { }
        });
    }

    private string EffectiveCorner()
    {
        return savedX.HasValue && savedY.HasValue ? "tl" : corner;
    }

    private void ResizeLoot(int dx, int dy)
    {
        if (!editMode || IsDisposed || closingForm) return;
        if (!resizing)
        {
            if (animating)
            {
                savedX = (int)Math.Round(targetX);
                savedY = (int)Math.Round(targetY);
                persistPending = true;
            }
            StopAnimation();
            resizing = true;
            resizeScaleX = scaleX;
            resizeScaleY = scaleY;
            resizeBaseHeight = Math.Max(40, panelHeight);
            if (persistPending)
            {
                persistPending = false;
                PersistLootPosition();
            }
        }
        float dpi = LootScale();
        dpiScale = dpi;
        Rectangle area = Screen.PrimaryScreen.WorkingArea;
        int signX, signY;
        double limitX, limitY;
        if (savedX.HasValue && savedY.HasValue)
        {
            int x = Math.Max(area.Left, Math.Min(area.Right - 1, savedX.Value));
            int y = Math.Max(area.Top, Math.Min(area.Bottom - 1, savedY.Value));
            savedX = x;
            savedY = y;
            signX = 1;
            signY = 1;
            limitX = Math.Max(MinScale, Math.Min(MaxScale, (area.Right - x) / (dpi * PanelWidth)));
            limitY = Math.Max(MinScale, Math.Min(MaxScale, (area.Bottom - y) / (dpi * resizeBaseHeight)));
        }
        else
        {
            signX = corner.EndsWith("l", StringComparison.Ordinal) ? 1 : -1;
            signY = corner.StartsWith("t", StringComparison.Ordinal) ? 1 : -1;
            limitX = Math.Max(MinScale, Math.Min(MaxScale, area.Width / (dpi * PanelWidth)));
            limitY = Math.Max(MinScale, Math.Min(MaxScale, area.Height / (dpi * resizeBaseHeight)));
        }
        resizeScaleX = Math.Max(MinScale, Math.Min(limitX, resizeScaleX + dx * signX / (double)PanelWidth));
        resizeScaleY = Math.Max(MinScale, Math.Min(limitY, resizeScaleY + dy * signY / (double)resizeBaseHeight));
        scaleX = Math.Round(resizeScaleX, 2);
        scaleY = Math.Round(resizeScaleY, 2);
        Place();
        ApplyPassThrough(true, false);
        PostScale();
    }

    private void EndResize()
    {
        if (!resizing) return;
        resizing = false;
        scaleX = Math.Round(Math.Max(MinScale, Math.Min(MaxScale, resizeScaleX)), 2);
        scaleY = Math.Round(Math.Max(MinScale, Math.Min(MaxScale, resizeScaleY)), 2);
        if (IsDisposed) return;
        Place();
        ApplyPassThrough(true, !editMode);
        PersistScale();
        PostScale();
    }

    private void PersistScale()
    {
        double sx = Math.Round(scaleX, 2);
        double sy = Math.Round(scaleY, 2);
        if (Math.Abs(sx - postedScaleX) < 0.0001 && Math.Abs(sy - postedScaleY) < 0.0001) return;
        postedScaleX = sx;
        postedScaleY = sy;
        string body = "{\"loot\":{\"scaleX\":" + sx.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture)
            + ",\"scaleY\":" + sy.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture) + "}}";
        Task.Run(delegate
        {
            try
            {
                var request = System.Net.WebRequest.Create("http://127.0.0.1:" + AtlasWindow.Port + "/api/overlay/config");
                request.Method = "POST";
                request.ContentType = "application/json";
                request.Timeout = 2000;
                byte[] data = Encoding.UTF8.GetBytes(body);
                request.ContentLength = data.Length;
                using (Stream stream = request.GetRequestStream()) stream.Write(data, 0, data.Length);
                using (var response = request.GetResponse()) { }
            }
            catch { }
        });
    }

    private void PostLoot(string rowJson)
    {
        if (IsDisposed) return;
        try
        {
            CoreWebView2 core = web.CoreWebView2;
            if (core != null) core.PostWebMessageAsJson("{\"type\":\"loot\",\"row\":" + rowJson + "}");
        }
        catch { }
    }

    private void PostClear()
    {
        if (IsDisposed) return;
        try
        {
            CoreWebView2 core = web.CoreWebView2;
            if (core != null) core.PostWebMessageAsJson("{\"type\":\"clear\"}");
        }
        catch { }
    }

    private void PostEdit(bool active)
    {
        if (IsDisposed) return;
        try
        {
            CoreWebView2 core = web.CoreWebView2;
            if (core != null)
                core.PostWebMessageAsJson("{\"type\":\"edit\",\"active\":" + (active ? "true" : "false") + ",\"corner\":\"" + EffectiveCorner() + "\",\"collapsed\":" + (collapsed ? "true" : "false") + ",\"rows\":" + rows + ",\"opacity\":" + activeOpacity.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture) + "}");
        }
        catch { }
    }

    private void PostScale()
    {
        if (IsDisposed || !pageReady) return;
        try
        {
            CoreWebView2 core = web.CoreWebView2;
            if (core != null)
                core.PostWebMessageAsJson("{\"type\":\"scale\",\"scaleX\":" + scaleX.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture)
                    + ",\"scaleY\":" + scaleY.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture) + "}");
        }
        catch { }
    }

    private void ApplyPassThrough(bool settle, bool passThrough)
    {
        if (IsDisposed || !IsHandleCreated) return;
        bool changed = SetClickThroughFlag(Handle, passThrough);
        NativeInput.EnumChildWindows(Handle, delegate(IntPtr child, IntPtr param)
        {
            // Clearing WS_EX_TRANSPARENT on the legacy render-host window blanks WebView2 content, so it stays transparent.
            if (SetClickThroughFlag(child, passThrough || IsRenderHost(child))) changed = true;
            return true;
        }, IntPtr.Zero);
        if (settle || changed)
            NativeInput.SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, SwpNoMove | SwpNoSize | SwpNoZOrder | SwpNoActivate | SwpFrameChanged);
    }

    private static bool IsRenderHost(IntPtr window)
    {
        StringBuilder name = new StringBuilder(64);
        NativeInput.GetClassName(window, name, name.Capacity);
        return name.ToString() == RenderHostClass;
    }

    private static bool SetClickThroughFlag(IntPtr window, bool passThrough)
    {
        int style = NativeInput.GetWindowLongPtr(window, GwlExStyle);
        int next = passThrough ? (style | WsExTransparent) : (style & ~WsExTransparent);
        if (next == style) return false;
        NativeInput.SetWindowLongPtr(window, GwlExStyle, next);
        return true;
    }

    private void Place()
    {
        if (IsDisposed) return;
        bool settle = false;
        if (animating)
        {
            savedX = (int)Math.Round(targetX);
            savedY = (int)Math.Round(targetY);
            persistPending = true;
            settle = true;
        }
        StopAnimation();
        Rectangle area = Screen.PrimaryScreen.WorkingArea;
        float scale = LootScale();
        dpiScale = scale;
        int width = (int)Math.Round(PanelWidth * scaleX * scale);
        int height = (int)Math.Round(panelHeight * scaleY * scale);
        int gap = (int)Math.Round(Gap * scale);
        int x, y;
        if (savedX.HasValue && savedY.HasValue)
        {
            x = Math.Max(area.Left, Math.Min(area.Right - width, savedX.Value));
            y = Math.Max(area.Top, Math.Min(area.Bottom - height, savedY.Value));
        }
        else
        {
            x = corner.EndsWith("l", StringComparison.Ordinal) ? area.Left + gap : area.Right - width - gap;
            y = corner.StartsWith("b", StringComparison.Ordinal) ? area.Bottom - height - gap : area.Top + gap;
            x = Math.Max(area.Left, Math.Min(area.Right - width, x));
            y = Math.Max(area.Top, Math.Min(area.Bottom - height, y));
        }
        Rectangle next = new Rectangle(x, y, Math.Max(1, width), Math.Max(1, height));
        if (Bounds != next) Bounds = next;
        if (settle && persistPending)
        {
            persistPending = false;
            PersistLootPosition();
        }
    }

    private static float LootScale()
    {
        using (Graphics graphics = Graphics.FromHwnd(IntPtr.Zero))
        {
            float scale = graphics.DpiX / 96f;
            return scale > 0f ? scale : 1f;
        }
    }
}

internal sealed class BuffAlertWindow : Form
{
    private sealed class AlertItem
    {
        public string Kind;
        public string Title;
        public string Detail;
        public string Name;
        public string TimeText;
        public int DisplayMs;
    }

    private readonly List<AlertItem> queue = new List<AlertItem>();
    private readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
    private readonly System.Windows.Forms.Timer animTimer = new System.Windows.Forms.Timer();
    private readonly Stopwatch animClock = new Stopwatch();
    private AlertItem current;
    private Image mascot;
    private Font titleFont;
    private Font detailFont;
    private Font metaFont;
    private float fontScale;
    private float animScale = 1f;
    private Rectangle baseBounds;
    private bool hiding;
    private bool closingForm;
    private const double VisibleOpacityLevel = 0.96;
    private const int EnterMs = 260;
    private const int ExitMs = 220;
    private const float EnterSlide = 18f;
    private const float ExitSlide = 12f;
    private const int WmNcHitTest = 0x0084;
    private const int WmMouseActivate = 0x0021;
    private const uint SwpNoSize = 0x0001;
    private const uint SwpNoMove = 0x0002;
    private const uint SwpNoZOrder = 0x0004;
    private const uint SwpNoActivate = 0x0010;

    protected override bool ShowWithoutActivation { get { return true; } }

    protected override CreateParams CreateParams
    {
        get
        {
            CreateParams cp = base.CreateParams;
            cp.ExStyle |= 0x00000080 | 0x08000000 | 0x00000020;
            return cp;
        }
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == WmNcHitTest) { m.Result = (IntPtr)(-1); return; }
        if (m.Msg == WmMouseActivate) { m.Result = (IntPtr)3; return; }
        base.WndProc(ref m);
    }

    public BuffAlertWindow()
    {
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        BackColor = Color.FromArgb(21, 16, 28);
        Opacity = 0;
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
        timer.Tick += delegate { OnAlertTick(); };
        animTimer.Interval = 15;
        animTimer.Tick += delegate { OnAnimTick(); };
        try
        {
            string path = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "app", "assets", "mascot-think.png");
            if (File.Exists(path)) mascot = Image.FromFile(path);
        }
        catch { mascot = null; }
    }

    public void ShowAlert(string kind, string title, string detail, string name, string timeText, int displayMs)
    {
        if (IsDisposed || closingForm) return;
        AlertItem item = new AlertItem();
        item.Kind = string.IsNullOrEmpty(kind) ? "fameScroll" : kind;
        item.Title = title ?? "";
        item.Detail = detail ?? "";
        item.Name = name ?? "";
        item.TimeText = timeText ?? "";
        item.DisplayMs = Math.Max(1200, Math.Min(15000, displayMs));
        if (current != null)
        {
            if (queue.Count >= 6) queue.RemoveAt(0);
            queue.Add(item);
            return;
        }
        ShowItem(item);
    }

    private void ShowItem(AlertItem item)
    {
        if (IsDisposed || closingForm) return;
        animTimer.Stop();
        hiding = false;
        current = item;
        LayoutWindow(item);
        if (!Visible) Show();
        else Invalidate();
        try { NativeInput.SetWindowPos(Handle, new IntPtr(-1), 0, 0, 0, 0, SwpNoMove | SwpNoSize | SwpNoActivate); } catch { }
        timer.Stop();
        timer.Interval = item.DisplayMs;
        timer.Start();
        StartEnter();
    }

    private void StartEnter()
    {
        if (IsDisposed || closingForm || current == null) return;
        hiding = false;
        animClock.Restart();
        ApplyAnimationFrame(0.0);
        if (!animTimer.Enabled) animTimer.Start();
    }

    private void StartExit()
    {
        if (IsDisposed || closingForm || current == null) return;
        hiding = true;
        animClock.Restart();
        if (!animTimer.Enabled) animTimer.Start();
    }

    private void OnAlertTick()
    {
        timer.Stop();
        if (IsDisposed || closingForm || current == null) return;
        StartExit();
    }

    private void OnAnimTick()
    {
        if (IsDisposed || closingForm) { animTimer.Stop(); return; }
        double durationMs = hiding ? ExitMs : EnterMs;
        double t = Math.Min(1.0, animClock.Elapsed.TotalMilliseconds / durationMs);
        ApplyAnimationFrame(t);
        if (t < 1.0) return;
        animTimer.Stop();
        if (!hiding)
        {
            ApplyAnimationFrame(1.0);
            return;
        }
        hiding = false;
        current = null;
        if (queue.Count > 0)
        {
            AlertItem next = queue[0];
            queue.RemoveAt(0);
            ShowItem(next);
            return;
        }
        Hide();
        Opacity = 0;
    }

    private void ApplyAnimationFrame(double t)
    {
        if (IsDisposed || baseBounds.Width <= 0 || baseBounds.Height <= 0) return;
        t = Math.Max(0.0, Math.Min(1.0, t));
        double eased;
        float offset;
        if (hiding)
        {
            eased = t * t;
            offset = -(float)(ExitSlide * animScale * eased);
            Opacity = Math.Max(0.0, VisibleOpacityLevel * (1.0 - eased));
        }
        else
        {
            double remaining = 1.0 - t;
            eased = 1.0 - remaining * remaining * remaining;
            offset = -(float)(EnterSlide * animScale * (1.0 - eased));
            Opacity = Math.Max(0.0, VisibleOpacityLevel * eased);
        }
        int y = baseBounds.Y + (int)Math.Round(offset);
        if (IsHandleCreated && (Bounds.X != baseBounds.X || Bounds.Y != y))
            NativeInput.SetWindowPos(Handle, IntPtr.Zero, baseBounds.X, y, 0, 0, SwpNoSize | SwpNoZOrder | SwpNoActivate);
    }

    private static float DpiScale()
    {
        try
        {
            using (Graphics graphics = Graphics.FromHwnd(IntPtr.Zero))
            {
                float scale = graphics.DpiX / 96f;
                return scale > 0f ? scale : 1f;
            }
        }
        catch { return 1f; }
    }

    private void EnsureFonts(float scale)
    {
        if (titleFont != null && Math.Abs(fontScale - scale) < 0.001f) return;
        if (titleFont != null) { try { titleFont.Dispose(); } catch { } }
        if (detailFont != null) { try { detailFont.Dispose(); } catch { } }
        if (metaFont != null) { try { metaFont.Dispose(); } catch { } }
        titleFont = new Font("Segoe UI", 15f * scale, FontStyle.Bold, GraphicsUnit.Pixel);
        detailFont = new Font("Segoe UI", 12f * scale, FontStyle.Regular, GraphicsUnit.Pixel);
        metaFont = new Font("Segoe UI", 11.5f * scale, FontStyle.Bold, GraphicsUnit.Pixel);
        fontScale = scale;
    }

    private Color AccentColor()
    {
        if (current != null && current.Kind == "food") return Color.FromArgb(224, 176, 88);
        if (current != null && current.Kind == "dragon") return Color.FromArgb(170, 142, 255);
        return Color.FromArgb(95, 211, 216);
    }

    private Color BorderColor()
    {
        if (current != null && current.Kind == "food") return Color.FromArgb(138, 109, 47);
        if (current != null && current.Kind == "dragon") return Color.FromArgb(116, 92, 190);
        return Color.FromArgb(47, 122, 133);
    }

    private static GraphicsPath RoundedRect(Rectangle rect, float radius)
    {
        GraphicsPath path = new GraphicsPath();
        float d = radius * 2f;
        if (d <= 0f) { path.AddRectangle(rect); return path; }
        if (d > rect.Width) d = rect.Width;
        if (d > rect.Height) d = rect.Height;
        path.AddArc(rect.X, rect.Y, d, d, 180f, 90f);
        path.AddArc(rect.Right - d, rect.Y, d, d, 270f, 90f);
        path.AddArc(rect.Right - d, rect.Bottom - d, d, d, 0f, 90f);
        path.AddArc(rect.X, rect.Bottom - d, d, d, 90f, 90f);
        path.CloseFigure();
        return path;
    }

    private void LayoutWindow(AlertItem item)
    {
        float scale = DpiScale();
        EnsureFonts(scale);
        int pad = (int)Math.Round(18 * scale);
        int mascotSize = (int)Math.Round(68 * scale);
        int gap = (int)Math.Round(14 * scale);
        int width = (int)Math.Round(440 * scale);
        int contentWidth = Math.Max((int)Math.Round(120 * scale), width - pad * 2 - mascotSize - gap);
        Size titleSize = TextRenderer.MeasureText(item.Title, titleFont, new Size(contentWidth, 1000), TextFormatFlags.WordBreak | TextFormatFlags.NoPrefix);
        Size detailSize = TextRenderer.MeasureText(item.Detail, detailFont, new Size(contentWidth, 1000), TextFormatFlags.WordBreak | TextFormatFlags.NoPrefix);
        int metaH = (int)Math.Round(24 * scale);
        int textH = titleSize.Height + (int)Math.Round(4 * scale) + detailSize.Height + (int)Math.Round(10 * scale) + metaH;
        int height = Math.Max(mascotSize + pad, pad * 2 + textH);
        Screen screen = Screen.PrimaryScreen;
        try
        {
            IntPtr foreground = NativeInput.GetForegroundWindow();
            if (foreground != IntPtr.Zero) screen = Screen.FromHandle(foreground);
        }
        catch { }
        Rectangle area = screen.WorkingArea;
        int x = area.Left + (area.Width - width) / 2;
        int y = area.Top + (int)Math.Round(48 * scale);
        if (y + height > area.Bottom) y = Math.Max(area.Top, area.Bottom - height - pad);
        Rectangle bounds = new Rectangle(x, y, width, height);
        baseBounds = bounds;
        animScale = scale;
        if (Bounds != bounds) Bounds = bounds;
        using (GraphicsPath path = RoundedRect(new Rectangle(0, 0, width, height), 16f * scale))
        {
            Region old = Region;
            Region = new Region(path);
            if (old != null) { try { old.Dispose(); } catch { } }
        }
        Invalidate();
    }

    protected override void OnPaintBackground(PaintEventArgs e)
    {
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        if (current == null) return;
        float scale = DpiScale();
        EnsureFonts(scale);
        Graphics g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        Rectangle rect = new Rectangle(0, 0, ClientSize.Width, ClientSize.Height);
        if (rect.Width <= 0 || rect.Height <= 0) return;
        Rectangle inner = new Rectangle(0, 0, Math.Max(1, rect.Width - 1), Math.Max(1, rect.Height - 1));
        using (LinearGradientBrush background = new LinearGradientBrush(inner, Color.FromArgb(42, 28, 60), Color.FromArgb(21, 16, 28), 35f))
            g.FillRectangle(background, inner);
        Color accent = AccentColor();
        Color borderColor = BorderColor();
        using (GraphicsPath cardPath = RoundedRect(inner, 16f * scale))
        using (Pen borderPen = new Pen(borderColor, Math.Max(1f, 1.5f * scale)))
        {
            g.DrawPath(borderPen, cardPath);
            int pad = (int)Math.Round(18 * scale);
            int mascotSize = (int)Math.Round(68 * scale);
            int gap = (int)Math.Round(14 * scale);
            Rectangle box = new Rectangle(pad, (ClientSize.Height - mascotSize) / 2, mascotSize, mascotSize);
            using (GraphicsPath boxPath = RoundedRect(box, 14f * scale))
            {
                using (SolidBrush boxFill = new SolidBrush(Color.FromArgb(15, 32, 38)))
                    g.FillPath(boxFill, boxPath);
                Region oldClip = g.Clip;
                g.SetClip(boxPath, CombineMode.Intersect);
                if (mascot != null)
                {
                    float ratio = Math.Min((float)box.Width / mascot.Width, (float)box.Height / mascot.Height);
                    int w = Math.Max(1, (int)Math.Round(mascot.Width * ratio));
                    int h = Math.Max(1, (int)Math.Round(mascot.Height * ratio));
                    g.DrawImage(mascot, new Rectangle(box.X + (box.Width - w) / 2, box.Y + (box.Height - h) / 2, w, h));
                }
                else
                {
                    using (SolidBrush fallback = new SolidBrush(Color.FromArgb(95, 211, 216)))
                    using (StringFormat format = new StringFormat())
                    {
                        format.Alignment = StringAlignment.Center;
                        format.LineAlignment = StringAlignment.Center;
                        g.DrawString("L", titleFont, fallback, new RectangleF(box.X, box.Y, box.Width, box.Height), format);
                    }
                }
                g.Clip = oldClip;
                using (Pen boxBorder = new Pen(Color.FromArgb(120, accent), Math.Max(1f, scale)))
                    g.DrawPath(boxBorder, boxPath);
            }
            int textX = pad + mascotSize + gap;
            int textW = Math.Max((int)Math.Round(80 * scale), ClientSize.Width - textX - pad);
            int y = pad;
            Size titleSize = TextRenderer.MeasureText(current.Title, titleFont, new Size(textW, 1000), TextFormatFlags.WordBreak | TextFormatFlags.NoPrefix);
            TextRenderer.DrawText(g, current.Title, titleFont, new Rectangle(textX, y, textW, titleSize.Height), Color.FromArgb(243, 246, 250), TextFormatFlags.WordBreak | TextFormatFlags.NoPrefix);
            y += titleSize.Height + (int)Math.Round(4 * scale);
            Size detailSize = TextRenderer.MeasureText(current.Detail, detailFont, new Size(textW, 1000), TextFormatFlags.WordBreak | TextFormatFlags.NoPrefix);
            TextRenderer.DrawText(g, current.Detail, detailFont, new Rectangle(textX, y, textW, detailSize.Height), Color.FromArgb(201, 209, 217), TextFormatFlags.WordBreak | TextFormatFlags.NoPrefix);
            y += detailSize.Height + (int)Math.Round(10 * scale);
            int rowH = (int)Math.Round(24 * scale);
            int timeW = TextRenderer.MeasureText(current.TimeText, metaFont, Size.Empty, TextFormatFlags.NoPrefix).Width;
            int pillGap = (int)Math.Round(8 * scale);
            int textPad = (int)Math.Round(7 * scale);
            if (!string.IsNullOrEmpty(current.TimeText))
            {
                int timeX = textX + textW - timeW;
                TextRenderer.DrawText(g, current.TimeText, metaFont, new Rectangle(timeX, y, timeW, rowH), Color.FromArgb(95, 211, 216), TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix | TextFormatFlags.VerticalCenter | TextFormatFlags.Right);
            }
            int pillMax = Math.Max((int)Math.Round(40 * scale), textW - (string.IsNullOrEmpty(current.TimeText) ? 0 : timeW + pillGap));
            Size nameSize = TextRenderer.MeasureText(current.Name, metaFont, new Size(10000, rowH), TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix);
            int pillW = Math.Min(pillMax, nameSize.Width + textPad * 2);
            Rectangle pill = new Rectangle(textX, y, Math.Max(textPad * 2, pillW), rowH);
            using (GraphicsPath pillPath = RoundedRect(pill, rowH / 2f))
            {
                using (SolidBrush pillFill = new SolidBrush(Color.FromArgb(46, accent)))
                    g.FillPath(pillFill, pillPath);
                using (Pen pillPen = new Pen(Color.FromArgb(170, accent), Math.Max(1f, scale)))
                    g.DrawPath(pillPen, pillPath);
            }
            TextRenderer.DrawText(g, current.Name, metaFont, new Rectangle(pill.X + textPad, pill.Y, Math.Max(1, pill.Width - textPad * 2), pill.Height), accent, TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis);
        }
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        closingForm = true;
        timer.Stop();
        animTimer.Stop();
        hiding = false;
        queue.Clear();
        current = null;
        base.OnFormClosing(e);
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (!disposing) return;
        try { timer.Dispose(); } catch { }
        try { animTimer.Dispose(); } catch { }
        if (titleFont != null) { try { titleFont.Dispose(); } catch { } titleFont = null; }
        if (detailFont != null) { try { detailFont.Dispose(); } catch { } detailFont = null; }
        if (metaFont != null) { try { metaFont.Dispose(); } catch { } metaFont = null; }
        if (mascot != null) { try { mascot.Dispose(); } catch { } mascot = null; }
    }
}
