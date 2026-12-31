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
using System.Web.Script.Serialization;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal static class PortalLog
{
    private static readonly string path = Environment.GetEnvironmentVariable("AO_LIANA_PORTAL_DEBUG");
    public static bool Enabled { get { return !string.IsNullOrEmpty(path); } }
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
    [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);
    [DllImport("user32.dll")] public static extern uint MapVirtualKey(uint code, uint mapType);
    [DllImport("user32.dll", SetLastError = true)] public static extern uint SendInput(uint count, INPUT[] inputs, int size);
    [StructLayout(LayoutKind.Sequential)]
    public struct KEYBDINPUT
    {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }
    [StructLayout(LayoutKind.Sequential)]
    public struct MOUSEINPUT
    {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }
    [StructLayout(LayoutKind.Explicit)]
    public struct INPUTUNION
    {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
    }
    [StructLayout(LayoutKind.Sequential)]
    public struct INPUT
    {
        public uint type;
        public INPUTUNION u;
    }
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

internal sealed class MacroConfigDto
{
    public MacroSpammerDto spammer { get; set; }
    public List<MacroRotationDto> rotations { get; set; }
    public MacroClickerDto clicker { get; set; }
}

internal sealed class MacroClickerDto
{
    public bool enabled { get; set; }
    public string recordKey { get; set; }
    public string playKey { get; set; }
    public int delayMs { get; set; }
    // Nullable: absent/null means default (1 pass), explicit 0 means infinite.
    public int? repeats { get; set; }
    public List<MacroClickDto> clicks { get; set; }
}

internal sealed class MacroClickDto
{
    public int x { get; set; }
    public int y { get; set; }
}

internal sealed class MacroSpammerDto
{
    public bool enabled { get; set; }
    public string key { get; set; }
    public string trigger { get; set; }
    public string mode { get; set; }
    public int intervalMs { get; set; }
}

internal sealed class MacroRotationDto
{
    public string id { get; set; }
    public string name { get; set; }
    public string trigger { get; set; }
    public string mode { get; set; }
    public bool enabled { get; set; }
    public List<MacroStepDto> steps { get; set; }
}

internal sealed class MacroStepDto
{
    public string key { get; set; }
    public int delayMs { get; set; }
}

internal sealed class MacroEngine : IDisposable
{
    private const int MaxRotations = 20;
    private const int MaxSteps = 12;
    private const int MaxClicks = 500;
    private const int MinClickDelay = 20;
    private const int MaxClickDelay = 60000;
    private const int DefaultClickDelay = 300;
    private const int MaxClickRepeats = 999;
    private const int DefaultClickRepeats = 1;
    private const int DefaultRecordKeyVk = 0x77;
    private const int DefaultPlayKeyVk = 0x78;
    private const int VkLeftButton = 0x01;
    private const ushort KeyEventScanCode = 0x0008;
    private const ushort KeyEventKeyUp = 0x0002;
    private const int SuppressMs = 100;
    private const uint InputMouse = 0;
    private const uint MouseMove = 0x0001;
    private const uint MouseLeftDown = 0x0002;
    private const uint MouseLeftUp = 0x0004;
    private const uint MouseAbsolute = 0x8000;
    private const uint MouseVirtualDesk = 0x4000;
    private const int SmXVirtualScreen = 76;
    private const int SmYVirtualScreen = 77;
    private const int SmCxVirtualScreen = 78;
    private const int SmCyVirtualScreen = 79;
    private const string RecordingPath = "/api/desktop/macros/recording";
    private const string RecordedPath = "/api/desktop/macros/recorded";
    private static readonly uint OwnPid = (uint)Process.GetCurrentProcess().Id;

    private struct ClickPoint
    {
        public int X;
        public int Y;
    }

    private sealed class PostItem
    {
        public string Path;
        public string Body;
    }

    private sealed class Step
    {
        public int Vk;
        public int Scan;
        public int DelayMs;
    }

    private sealed class Rotation
    {
        public int TriggerVk;
        public string Mode;
        public List<Step> Steps;
        public bool PrevDown;
        public bool Toggle;
        public bool Running;
        public int StepIndex;
        public long NextAt;
    }

    private sealed class Config
    {
        public bool SpamEnabled;
        public int SpamKeyVk;
        public int SpamKeyScan;
        public int SpamTriggerVk;
        public string SpamMode;
        public int SpamInterval;
        public bool SpamPrevDown;
        public bool SpamToggle;
        public bool SpamRunning;
        public long SpamNextAt;
        public List<Rotation> Rotations = new List<Rotation>();
        public bool ClickerEnabled;
        public int RecordKeyVk = DefaultRecordKeyVk;
        public int PlayKeyVk = DefaultPlayKeyVk;
        public int ClickDelayMs = DefaultClickDelay;
        // 0 = infinite, 1..999 = number of full passes over ClickerClicks.
        public int ClickRepeats = DefaultClickRepeats;
        public List<ClickPoint> ClickerClicks = new List<ClickPoint>();
        public bool RecordPrevDown;
        public bool PlayPrevDown;
        public bool LeftPrevDown;
        public readonly long[] SuppressUntil = new long[256];
        public bool HasWork { get { return SpamEnabled || Rotations.Count > 0 || ClickerEnabled; } }
    }

    private readonly int port;
    private readonly object sync = new object();
    private readonly Thread worker;
    private volatile Config config;
    private volatile bool disposed;
    // Clicker recording and playback run on the worker thread; the UI thread only flips
    // these flags under sync and queues HTTP posts for the worker to send.
    private readonly List<ClickPoint> recorded = new List<ClickPoint>();
    private readonly Queue<PostItem> posts = new Queue<PostItem>();
    private bool recording;
    private bool playing;
    private bool playRequireFocus;
    private int playDelayMs;
    private int playIndex;
    private long playNextAt;
    private List<ClickPoint> playQueue;
    // 0 = infinite, 1..999 = passes configured for the current playback.
    private int playRepeats;
    // -1 = infinite; 0 = no full passes left after the current one; >0 = passes left.
    private int playPassesLeft;
    private int playPassesDone;
    private int playClicksDone;

    public MacroEngine(int serverPort)
    {
        port = serverPort;
        worker = new Thread(Loop);
        worker.IsBackground = true;
        worker.Name = "AOLianaMacros";
        worker.Start();
    }

    public void Apply(MacroConfigDto dto)
    {
        Config next = Build(dto);
        lock (sync)
        {
            Config previous = config;
            if (previous != null && previous.ClickerEnabled && next.ClickerEnabled)
            {
                // Keep hotkey edge state across config refreshes (e.g. the macros signal sent right
                // after "recorded") so a still-held record key does not trigger a new recording.
                next.RecordPrevDown = previous.RecordPrevDown;
                next.PlayPrevDown = previous.PlayPrevDown;
                next.LeftPrevDown = previous.LeftPrevDown;
            }
            config = next;
            if (!next.ClickerEnabled)
            {
                StopPlaybackLocked("clicker playback stopped: disabled");
                if (recording) StopRecordingLocked();
            }
        }
    }

    public void RequestStartRecord()
    {
        lock (sync)
        {
            Config cfg = config;
            if (cfg == null || !cfg.ClickerEnabled)
            {
                posts.Enqueue(new PostItem { Path = RecordingPath, Body = "{\"recording\":false,\"count\":0}" });
                PortalLog.Write("clicker start-record ignored: disabled");
                return;
            }
            if (playing)
            {
                posts.Enqueue(new PostItem { Path = RecordingPath, Body = "{\"recording\":false}" });
                PortalLog.Write("clicker start-record ignored: playback active");
                return;
            }
            if (recording)
            {
                posts.Enqueue(new PostItem { Path = RecordingPath, Body = "{\"recording\":true,\"count\":" + recorded.Count + "}" });
                PortalLog.Write("clicker start-record ignored: already recording");
                return;
            }
            StartRecordingLocked();
        }
    }

    public void RequestStopRecord()
    {
        lock (sync)
        {
            if (recording)
            {
                StopRecordingLocked();
                return;
            }
            posts.Enqueue(new PostItem { Path = RecordingPath, Body = "{\"recording\":false}" });
            PortalLog.Write("clicker stop-record ignored: not recording");
        }
    }

    public void RequestPlay()
    {
        lock (sync)
        {
            Config cfg = config;
            if (cfg == null || !cfg.ClickerEnabled)
            {
                PortalLog.Write("clicker play ignored: disabled");
                return;
            }
            if (recording)
            {
                PortalLog.Write("clicker play ignored: recording active");
                return;
            }
            if (playing)
            {
                PortalLog.Write("clicker play ignored: already playing");
                return;
            }
            if (cfg.ClickerClicks == null || cfg.ClickerClicks.Count == 0)
            {
                PortalLog.Write("clicker play ignored: no clicks");
                return;
            }
            StartPlaybackLocked(cfg.ClickerClicks, cfg.ClickDelayMs, false, "command", cfg.ClickRepeats);
        }
    }

    public void RequestStopPlayback()
    {
        lock (sync)
        {
            if (!playing) return;
            StopPlaybackLocked("clicker playback stopped by command");
        }
    }

    private void StartRecordingLocked()
    {
        recording = true;
        recorded.Clear();
        posts.Enqueue(new PostItem { Path = RecordingPath, Body = "{\"recording\":true,\"count\":0}" });
        PortalLog.Write("clicker recording started");
    }

    private void StopRecordingLocked()
    {
        recording = false;
        int count = recorded.Count;
        posts.Enqueue(new PostItem { Path = RecordedPath, Body = BuildRecordedBody(recorded) });
        PortalLog.Write("clicker recording stopped clicks=" + count);
    }

    private static string RepeatLabel(int repeats)
    {
        return repeats <= 0 ? "0 (infinite)" : repeats.ToString();
    }

    private void StopPlaybackLocked(string reason)
    {
        if (!playing) return;
        string repeats = RepeatLabel(playRepeats);
        int passes = playPassesDone;
        int clicks = playClicksDone;
        playing = false;
        playQueue = null;
        playIndex = 0;
        playNextAt = 0;
        playRepeats = 0;
        playPassesLeft = 0;
        playPassesDone = 0;
        playClicksDone = 0;
        PortalLog.Write(reason + " passes=" + passes + " clicks=" + clicks + " repeats=" + repeats);
    }

    private void StartPlaybackLocked(List<ClickPoint> clicks, int delayMs, bool requireFocus, string source, int repeats)
    {
        if (recording || playing || clicks == null || clicks.Count == 0) return;
        int clampedRepeats = repeats <= 0 ? 0 : Math.Min(MaxClickRepeats, repeats);
        playQueue = new List<ClickPoint>(clicks);
        playIndex = 0;
        playNextAt = 0;
        playDelayMs = Math.Min(MaxClickDelay, Math.Max(MinClickDelay, delayMs));
        playRequireFocus = requireFocus;
        playRepeats = clampedRepeats;
        playPassesLeft = clampedRepeats == 0 ? -1 : clampedRepeats - 1;
        playPassesDone = 0;
        playClicksDone = 0;
        playing = true;
        PortalLog.Write("clicker playback started via " + source + " clicks=" + playQueue.Count + " delay=" + playDelayMs + " repeats=" + RepeatLabel(playRepeats) + " focus=" + requireFocus);
    }

    public void Dispose()
    {
        if (disposed) return;
        disposed = true;
        lock (sync) { config = null; }
        try { if (worker.IsAlive) worker.Join(500); } catch { }
    }

    private void Loop()
    {
        while (!disposed)
        {
            DrainPosts();
            Config current = config;
            if (current == null || !current.HasWork)
            {
                Thread.Sleep(40);
                continue;
            }
            try { Tick(current); }
            catch (Exception error)
            {
                PortalLog.Write("macro tick failed: " + error.Message);
                Thread.Sleep(120);
            }
            Thread.Sleep(4);
        }
    }

    private void Tick(Config cfg)
    {
        long now = NowMs();
        TickClicker(cfg, now);
        if (OverlayForeground.Current(false) != OverlayForeground.Target.Game)
        {
            ResetRuntime(cfg);
            return;
        }
        TickSpammer(cfg, now);
        for (int i = 0; i < cfg.Rotations.Count; i++) TickRotation(cfg, cfg.Rotations[i], now);
    }

    private void TickClicker(Config cfg, long now)
    {
        if (!cfg.ClickerEnabled)
        {
            lock (sync)
            {
                StopPlaybackLocked("clicker playback stopped: disabled");
                if (recording) StopRecordingLocked();
            }
            return;
        }
        bool recordDown = IsKeyDown(cfg.RecordKeyVk);
        bool recordRising = recordDown && !cfg.RecordPrevDown;
        cfg.RecordPrevDown = recordDown;
        bool playDown = IsKeyDown(cfg.PlayKeyVk);
        bool playRising = playDown && !cfg.PlayPrevDown;
        cfg.PlayPrevDown = playDown;
        bool leftDown = (NativeInput.GetAsyncKeyState(VkLeftButton) & 0x8000) != 0;
        bool leftRising = leftDown && !cfg.LeftPrevDown;
        cfg.LeftPrevDown = leftDown;

        if (recordRising)
        {
            lock (sync)
            {
                if (playing) PortalLog.Write("clicker record hotkey ignored: playback active");
                else if (recording) StopRecordingLocked();
                else StartRecordingLocked();
            }
        }
        if (playRising)
        {
            // Play hotkey is a start/stop toggle: if playback is running (started by hotkey or by
            // a server command) it is stopped and no new playback is started on this key press.
            bool stopped = false;
            lock (sync)
            {
                if (playing)
                {
                    StopPlaybackLocked("clicker playback stopped by hotkey");
                    stopped = true;
                }
            }
            if (!stopped)
            {
                bool busy;
                lock (sync) { busy = recording || playing; }
                if (!busy && cfg.ClickerClicks != null && cfg.ClickerClicks.Count > 0 &&
                    OverlayForeground.Current(false) == OverlayForeground.Target.Game)
                {
                    lock (sync) { StartPlaybackLocked(cfg.ClickerClicks, cfg.ClickDelayMs, true, "hotkey", cfg.ClickRepeats); }
                }
            }
        }
        // Left clicks are recorded globally (game, other windows and desktop); clicks inside own
        // AO Liana windows and playback-generated clicks are skipped.
        if (leftRising) CaptureLeftClick();
        TickPlayback(now);
    }

    private void CaptureLeftClick()
    {
        lock (sync)
        {
            if (!recording || playing) return;
            if (recorded.Count >= MaxClicks) return;
            if (IsOwnWindowForeground()) return;
            NativeInput.POINT point;
            if (!NativeInput.GetCursorPos(out point)) return;
            recorded.Add(new ClickPoint { X = point.X, Y = point.Y });
            int count = recorded.Count;
            PortalLog.Write("clicker recorded click x=" + point.X + " y=" + point.Y + " count=" + count);
            if (count >= MaxClicks) StopRecordingLocked();
            else posts.Enqueue(new PostItem { Path = RecordingPath, Body = "{\"recording\":true,\"count\":" + count + "}" });
        }
    }

    private void TickPlayback(long now)
    {
        lock (sync)
        {
            if (!playing) return;
            if (playRequireFocus && OverlayForeground.Current(false) != OverlayForeground.Target.Game)
            {
                StopPlaybackLocked("clicker playback stopped: game lost focus");
                return;
            }
            if (playNextAt != 0 && now < playNextAt) return;
            if (playQueue == null || playIndex >= playQueue.Count)
            {
                StopPlaybackLocked("clicker playback stopped: no clicks");
                return;
            }
            ClickPoint point = playQueue[playIndex];
            ClickAt(point.X, point.Y);
            playIndex++;
            playClicksDone++;
            if (playIndex >= playQueue.Count)
            {
                playPassesDone++;
                if (playPassesLeft == -1 || playPassesLeft > 0)
                {
                    if (playPassesLeft > 0) playPassesLeft--;
                    playIndex = 0;
                    playNextAt = NowMs() + playDelayMs;
                }
                else
                {
                    string repeats = RepeatLabel(playRepeats);
                    int passes = playPassesDone;
                    int clicks = playClicksDone;
                    playing = false;
                    playQueue = null;
                    playIndex = 0;
                    playNextAt = 0;
                    playRepeats = 0;
                    playPassesLeft = 0;
                    playPassesDone = 0;
                    playClicksDone = 0;
                    PortalLog.Write("clicker playback finished passes=" + passes + " clicks=" + clicks + " repeats=" + repeats);
                }
            }
            else
            {
                playNextAt = NowMs() + playDelayMs;
            }
        }
    }

    private void DrainPosts()
    {
        while (!disposed)
        {
            PostItem item;
            lock (sync)
            {
                if (posts.Count == 0) return;
                item = posts.Dequeue();
            }
            PostJson(item.Path, item.Body);
        }
    }

    private void PostJson(string path, string body)
    {
        try
        {
            var request = (System.Net.HttpWebRequest)System.Net.WebRequest.Create("http://127.0.0.1:" + port + path);
            request.Method = "POST";
            request.ContentType = "application/json";
            request.Timeout = 800;
            request.ReadWriteTimeout = 800;
            byte[] data = Encoding.UTF8.GetBytes(body);
            request.ContentLength = data.Length;
            using (Stream stream = request.GetRequestStream()) stream.Write(data, 0, data.Length);
            using (var response = request.GetResponse()) { }
        }
        catch (Exception error)
        {
            PortalLog.Write("clicker post " + path + " failed: " + error.Message);
        }
    }

    private static string BuildRecordedBody(List<ClickPoint> clicks)
    {
        StringBuilder builder = new StringBuilder();
        builder.Append("{\"clicks\":[");
        for (int i = 0; i < clicks.Count; i++)
        {
            if (i > 0) builder.Append(',');
            builder.Append("{\"x\":");
            builder.Append(clicks[i].X);
            builder.Append(",\"y\":");
            builder.Append(clicks[i].Y);
            builder.Append('}');
        }
        builder.Append("]}");
        return builder.ToString();
    }

    private static void ClickAt(int x, int y)
    {
        int left = NativeInput.GetSystemMetrics(SmXVirtualScreen);
        int top = NativeInput.GetSystemMetrics(SmYVirtualScreen);
        int width = NativeInput.GetSystemMetrics(SmCxVirtualScreen);
        int height = NativeInput.GetSystemMetrics(SmCyVirtualScreen);
        if (width <= 0 || height <= 0) return;
        int normalizedX = NormalizeAxis(x, left, width);
        int normalizedY = NormalizeAxis(y, top, height);
        NativeInput.INPUT[] inputs = new NativeInput.INPUT[3];
        inputs[0].type = InputMouse;
        inputs[0].u.mi.dx = normalizedX;
        inputs[0].u.mi.dy = normalizedY;
        inputs[0].u.mi.dwFlags = MouseMove | MouseAbsolute | MouseVirtualDesk;
        inputs[1].type = InputMouse;
        inputs[1].u.mi.dwFlags = MouseLeftDown;
        inputs[2].type = InputMouse;
        inputs[2].u.mi.dwFlags = MouseLeftUp;
        NativeInput.SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(NativeInput.INPUT)));
    }

    private static int NormalizeAxis(int value, int origin, int size)
    {
        if (size <= 1) return 0;
        double scaled = (double)(value - origin) * 65535.0 / (double)(size - 1);
        if (scaled < 0) scaled = 0;
        if (scaled > 65535) scaled = 65535;
        return (int)Math.Round(scaled);
    }

    private static bool IsKeyDown(int vk)
    {
        if (vk <= 0 || vk >= 256) return false;
        return (NativeInput.GetAsyncKeyState(vk) & 0x8000) != 0;
    }

    private static bool IsOwnWindowForeground()
    {
        IntPtr foreground = NativeInput.GetForegroundWindow();
        if (foreground == IntPtr.Zero) return false;
        uint pid;
        NativeInput.GetWindowThreadProcessId(foreground, out pid);
        return pid != 0 && pid == OwnPid;
    }

    private static void ResetRuntime(Config cfg)
    {
        cfg.SpamPrevDown = false;
        cfg.SpamRunning = false;
        cfg.SpamToggle = false;
        cfg.SpamNextAt = 0;
        for (int i = 0; i < cfg.Rotations.Count; i++)
        {
            Rotation rotation = cfg.Rotations[i];
            rotation.PrevDown = false;
            rotation.Toggle = false;
            rotation.Running = false;
            rotation.StepIndex = 0;
            rotation.NextAt = 0;
        }
    }

    private static void TickSpammer(Config cfg, long now)
    {
        if (!cfg.SpamEnabled)
        {
            cfg.SpamRunning = false;
            cfg.SpamNextAt = 0;
            return;
        }
        bool down = IsDown(cfg.SpamTriggerVk, cfg, now);
        bool rising = down && !cfg.SpamPrevDown;
        cfg.SpamPrevDown = down;
        if (cfg.SpamMode == "toggle")
        {
            if (rising) cfg.SpamToggle = !cfg.SpamToggle;
            cfg.SpamRunning = cfg.SpamToggle;
        }
        else
        {
            cfg.SpamRunning = down;
        }
        if (!cfg.SpamRunning)
        {
            cfg.SpamNextAt = 0;
            return;
        }
        if (cfg.SpamNextAt == 0 || now >= cfg.SpamNextAt)
        {
            Tap(cfg, cfg.SpamKeyVk, cfg.SpamKeyScan, now);
            cfg.SpamNextAt = now + cfg.SpamInterval;
        }
    }

    private static void TickRotation(Config cfg, Rotation rotation, long now)
    {
        if (rotation.Steps.Count == 0) return;
        bool down = IsDown(rotation.TriggerVk, cfg, now);
        bool rising = down && !rotation.PrevDown;
        rotation.PrevDown = down;
        if (rotation.Mode == "toggle")
        {
            if (rising)
            {
                rotation.Toggle = !rotation.Toggle;
                rotation.Running = rotation.Toggle;
                rotation.StepIndex = 0;
                rotation.NextAt = 0;
            }
        }
        else if (rotation.Mode == "press")
        {
            if (rising)
            {
                rotation.Running = true;
                rotation.StepIndex = 0;
                rotation.NextAt = 0;
            }
        }
        else
        {
            if (!down)
            {
                rotation.Running = false;
                rotation.StepIndex = 0;
                rotation.NextAt = 0;
                return;
            }
            if (!rotation.Running)
            {
                rotation.Running = true;
                rotation.StepIndex = 0;
                rotation.NextAt = 0;
            }
        }
        if (!rotation.Running) return;
        if (rotation.NextAt != 0 && now < rotation.NextAt) return;
        Step step = rotation.Steps[rotation.StepIndex];
        Tap(cfg, step.Vk, step.Scan, now);
        bool last = rotation.StepIndex + 1 >= rotation.Steps.Count;
        if (rotation.Mode == "press" && last)
        {
            rotation.Running = false;
            rotation.StepIndex = 0;
            rotation.NextAt = 0;
            return;
        }
        rotation.StepIndex = last ? 0 : rotation.StepIndex + 1;
        rotation.NextAt = now + step.DelayMs;
    }

    private static bool IsDown(int vk, Config cfg, long now)
    {
        if (vk <= 0 || vk >= 256 || now < cfg.SuppressUntil[vk]) return false;
        return (NativeInput.GetAsyncKeyState(vk) & 0x8000) != 0;
    }

    private static void Tap(Config cfg, int vk, int scan, long now)
    {
        if (vk <= 0 || vk >= 256 || scan <= 0) return;
        NativeInput.INPUT[] inputs = new NativeInput.INPUT[2];
        inputs[0].type = 1;
        inputs[0].u.ki.wScan = (ushort)scan;
        inputs[0].u.ki.dwFlags = KeyEventScanCode;
        inputs[1].type = 1;
        inputs[1].u.ki.wScan = (ushort)scan;
        inputs[1].u.ki.dwFlags = KeyEventScanCode | KeyEventKeyUp;
        NativeInput.SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(NativeInput.INPUT)));
        cfg.SuppressUntil[vk] = now + SuppressMs;
    }

    private static long NowMs()
    {
        return (long)(Stopwatch.GetTimestamp() * (1000.0 / Stopwatch.Frequency));
    }

    private static Config Build(MacroConfigDto dto)
    {
        Config cfg = new Config();
        if (dto == null) return cfg;
        MacroSpammerDto spam = dto.spammer;
        if (spam != null && spam.enabled)
        {
            int keyVk = VirtualKey(spam.key);
            if (keyVk == 0) keyVk = VirtualKey("Q");
            int triggerVk = VirtualKey(spam.trigger);
            if (triggerVk == 0) triggerVk = VirtualKey("F1");
            int keyScan = ScanCode(keyVk);
            if (keyVk > 0 && triggerVk > 0 && keyScan > 0)
            {
                cfg.SpamEnabled = true;
                cfg.SpamKeyVk = keyVk;
                cfg.SpamKeyScan = keyScan;
                cfg.SpamTriggerVk = triggerVk;
                cfg.SpamMode = string.Equals(spam.mode, "toggle", StringComparison.OrdinalIgnoreCase) ? "toggle" : "hold";
                int interval = spam.intervalMs <= 0 ? 50 : spam.intervalMs;
                cfg.SpamInterval = Math.Min(1000, Math.Max(20, interval));
            }
        }
        if (dto.rotations != null)
        {
            int count = Math.Min(MaxRotations, dto.rotations.Count);
            for (int i = 0; i < count; i++)
            {
                MacroRotationDto source = dto.rotations[i];
                if (source == null || !source.enabled) continue;
                int triggerVk = VirtualKey(source.trigger);
                if (triggerVk == 0) continue;
                string mode = "hold";
                if (string.Equals(source.mode, "toggle", StringComparison.OrdinalIgnoreCase)) mode = "toggle";
                else if (string.Equals(source.mode, "press", StringComparison.OrdinalIgnoreCase)) mode = "press";
                List<Step> steps = new List<Step>();
                if (source.steps != null)
                {
                    int stepCount = Math.Min(MaxSteps, source.steps.Count);
                    for (int j = 0; j < stepCount; j++)
                    {
                        MacroStepDto rawStep = source.steps[j];
                        if (rawStep == null) continue;
                        int keyVk = VirtualKey(rawStep.key);
                        int keyScan = ScanCode(keyVk);
                        if (keyVk <= 0 || keyScan <= 0) continue;
                        int delay = Math.Min(5000, Math.Max(0, rawStep.delayMs));
                        steps.Add(new Step { Vk = keyVk, Scan = keyScan, DelayMs = delay });
                    }
                }
                if (steps.Count == 0) continue;
                cfg.Rotations.Add(new Rotation { TriggerVk = triggerVk, Mode = mode, Steps = steps });
            }
        }
        MacroClickerDto clicker = dto.clicker;
        if (clicker != null)
        {
            List<ClickPoint> clicks = new List<ClickPoint>();
            if (clicker.clicks != null)
            {
                int clickCount = Math.Min(MaxClicks, clicker.clicks.Count);
                for (int i = 0; i < clickCount; i++)
                {
                    MacroClickDto rawClick = clicker.clicks[i];
                    if (rawClick == null) continue;
                    clicks.Add(new ClickPoint { X = rawClick.x, Y = rawClick.y });
                }
            }
            cfg.ClickerClicks = clicks;
            cfg.ClickerEnabled = clicker.enabled;
            int recordVk = VirtualKey(clicker.recordKey);
            if (recordVk == 0) recordVk = DefaultRecordKeyVk;
            int playVk = VirtualKey(clicker.playKey);
            if (playVk == 0) playVk = DefaultPlayKeyVk;
            cfg.RecordKeyVk = recordVk;
            cfg.PlayKeyVk = playVk;
            int delay = clicker.delayMs <= 0 ? DefaultClickDelay : clicker.delayMs;
            cfg.ClickDelayMs = Math.Min(MaxClickDelay, Math.Max(MinClickDelay, delay));
            // repeats is nullable: absent/null -> default 1 pass, explicit 0 -> infinite.
            int repeats = DefaultClickRepeats;
            if (clicker.repeats.HasValue) repeats = Math.Min(MaxClickRepeats, Math.Max(0, clicker.repeats.Value));
            cfg.ClickRepeats = repeats;
        }
        return cfg;
    }

    private static int VirtualKey(string key)
    {
        string value = (key ?? "").Trim().ToUpperInvariant();
        if (value == "SPACE") return 0x20;
        if (value.Length == 1)
        {
            char c = value[0];
            if (c >= 'A' && c <= 'Z') return c;
            if (c >= '0' && c <= '9') return c;
            return 0;
        }
        if (value.Length >= 2 && value.Length <= 3 && value[0] == 'F')
        {
            int number;
            if (int.TryParse(value.Substring(1), out number) && number >= 1 && number <= 12) return 0x70 + number - 1;
        }
        return 0;
    }

    private static int ScanCode(int vk)
    {
        if (vk <= 0) return 0;
        return (int)NativeInput.MapVirtualKey((uint)vk, 0);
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
    private volatile bool secondaryAvailable;
    private int requestId;
    private readonly List<OcrWord> pending = new List<OcrWord>();
    private bool done;
    private bool ok;
    private int originX;
    private int originY;

    public OcrWorker(string scriptPath) { this.scriptPath = scriptPath; }

    public bool Ready { get { return ready && !dead; } }
    public bool Dead { get { return dead; } }
    // True when the worker has a second recognizer (ru-RU) for Cyrillic tooltip headers / closing hints.
    public bool HasSecondary { get { return secondaryAvailable; } }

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
                if (line.StartsWith("ENGINE ", StringComparison.Ordinal))
                {
                    int secondaryIndex = line.IndexOf("secondary=", StringComparison.Ordinal);
                    if (secondaryIndex >= 0)
                    {
                        string tag = line.Substring(secondaryIndex + "secondary=".Length).Trim();
                        secondaryAvailable = tag.Length > 0;
                    }
                    PortalLog.Write(line);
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
        return Exchange("rect", screenRect.X + " " + screenRect.Y + " " + screenRect.Width + " " + screenRect.Height, screenRect.X, screenRect.Y, true, 5000);
    }

    // Secondary ru-RU reading of a region of the frame cached by the last Recognize call (no new
    // screenshot). Words are returned in absolute screen coordinates like Recognize.
    public List<OcrWord> RecognizeCyrillic(Rectangle screenRect, int lineOffset)
    {
        return Exchange("ru", lineOffset + " " + screenRect.X + " " + screenRect.Y + " " + screenRect.Width + " " + screenRect.Height, screenRect.X, screenRect.Y, true, 5000);
    }

    // Primary en-US reading of a region of the cached frame after isolating the bright bold white zone
    // line (binarize threshold 210). Recovers zone names the plain 2.5x bilinear pass smears on some crops.
    public List<OcrWord> RecognizeBinarized(Rectangle screenRect, int lineOffset)
    {
        return Exchange("bin", lineOffset + " " + screenRect.X + " " + screenRect.Y + " " + screenRect.Width + " " + screenRect.Height, screenRect.X, screenRect.Y, true, 5000);
    }

    public List<OcrWord> RecognizeFull(int lineOffset)
    {
        return Exchange("full", lineOffset.ToString(), 0, 0, false, 5000);
    }

    private List<OcrWord> Exchange(string kind, string args, int ox, int oy, bool setOrigin, int timeoutMs)
    {
        lock (sync)
        {
            if (dead || !ready || process == null || input == null) return null;
            requestId++;
            int id = requestId;
            pending.Clear();
            done = false;
            ok = false;
            if (setOrigin)
            {
                originX = ox;
                originY = oy;
            }
            try
            {
                input.WriteLine(kind + " " + id + " " + args);
                input.Flush();
            }
            catch { dead = true; return null; }
            int deadline = Environment.TickCount + timeoutMs;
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
    private readonly string worldZonesPath;
    private readonly int port;
    private readonly object gate = new object();
    private readonly ZoneMatcher matcher = new ZoneMatcher();
    private readonly WorldZoneMatcher worldMatcher = new WorldZoneMatcher();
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
    private int hoverScans;
    private int nextScanTick;
    private int cursorX = int.MinValue;
    private int cursorY = int.MinValue;
    private int lastMoveTick;
    private uint cachedPid;
    private string loggedState = "";
    // Confirmation gate: a hit from MatchZone is only a candidate until a second, fresh OCR pass
    // (cursor still, same zone + kind, zone line bounding box within StableTolerancePx) reproduces it.
    private string candidateZone = "";
    private string candidateKind = "";
    private int candidateClosesInMs;
    private Rectangle candidateRect;
    private int candidateCursorX;
    private int candidateCursorY;
    private const int LoopTickMs = 10;
    private const int SettleMs = 40;
    private const int MaxHoverScans = 4;
    private const int ConfirmIntervalMs = 105;
    private const int StableTolerancePx = 28;
    private const int ExtraCandidateScans = 4;
    // Hand jitter while the cursor rests on a tooltip: a pending candidate survives cursor movement up to
    // this Manhattan distance from the position where it was first seen (the capture crop follows the
    // cursor and SameCandidate compensates the shift). Deliberate movement rejects it immediately.
    private const int CursorJitterPx = 14;

    public PortalDetector(Func<Rectangle?> overlayBounds, string scriptPath, string zonesPath, string worldZonesPath, int port)
    {
        this.overlayBounds = overlayBounds;
        this.scriptPath = scriptPath;
        this.zonesPath = zonesPath;
        this.worldZonesPath = worldZonesPath;
        this.port = port;
        LoadZones();
        LoadWorldZones();
        PortalLog.Write("detector start zones=" + matcher.Count + " worldZones=" + worldMatcher.Count + " script=" + File.Exists(scriptPath));
        thread = new Thread(Loop);
        thread.IsBackground = true;
        thread.Start();
    }

    private void Loop()
    {
        while (running)
        {
            Thread.Sleep(LoopTickMs);
            try { Tick(); } catch { }
        }
        DisposeWorker();
    }

    private OcrWorker EnsureWorker()
    {
        OcrWorker current;
        lock (gate) { current = worker; }
        if (current == null)
        {
            if (!File.Exists(scriptPath)) return null;
            PortalLog.Write("starting worker");
            current = new OcrWorker(scriptPath);
            lock (gate) { worker = current; }
            current.Start();
            return current;
        }
        if (current.Dead)
        {
            PortalLog.Write("worker dead");
            DisposeWorker();
            return null;
        }
        return current;
    }

    private void Tick()
    {
        Rectangle? bounds = overlayBounds();
        if (!bounds.HasValue) { LogState("overlay-inactive"); ResetSession(); return; }
        if (!IsGameForeground(NativeInput.GetForegroundWindow())) { LogState("not-game-foreground"); ResetSession(); return; }
        LogState("game-foreground");
        OcrWorker current = EnsureWorker();
        NativeInput.POINT point;
        if (!NativeInput.GetCursorPos(out point)) return;
        int now = Environment.TickCount;
        int moved = cursorX == int.MinValue ? 9999 : Math.Abs(point.X - cursorX) + Math.Abs(point.Y - cursorY);
        if (moved > 3 || cursorX == int.MinValue)
        {
            bool keepCandidate = false;
            if (cursorX != int.MinValue && CandidatePending)
            {
                int drift = Math.Abs(point.X - candidateCursorX) + Math.Abs(point.Y - candidateCursorY);
                keepCandidate = drift <= CursorJitterPx;
            }
            if (!keepCandidate)
            {
                if (CandidatePending) PortalLog.Write("candidate rejected: moved " + candidateKind + ":" + candidateZone + "@" + RectLabel(candidateRect));
                ClearCandidate();
                cursorX = point.X;
                cursorY = point.Y;
                lastMoveTick = now;
                hoverScans = 0;
                nextScanTick = 0;
                return;
            }
            // Small hand jitter while a candidate waits for confirmation: keep the candidate and the
            // scan schedule, only refresh the last cursor position (the capture follows the cursor).
            cursorX = point.X;
            cursorY = point.Y;
        }
        if (bounds.Value.Contains(point.X, point.Y)) return;
        // Probe passes are limited by MaxHoverScans; a pending candidate gets ExtraCandidateScans more so
        // the confirmation pass can never be cut off by the probe limit (miss gaps 40/110/220 stay intact).
        if (hoverScans >= MaxHoverScans && !CandidatePending) return;
        if (hoverScans >= MaxHoverScans + ExtraCandidateScans)
        {
            if (CandidatePending) PortalLog.Write("candidate rejected: scan-budget " + candidateKind + ":" + candidateZone + "@" + RectLabel(candidateRect));
            ClearCandidate();
            return;
        }
        if (unchecked(now - lastMoveTick) < SettleMs) return;
        if (nextScanTick != 0 && unchecked(now - nextScanTick) < 0) return;
        if (current == null) return;
        if (!current.Ready) return;
        PortalLog.Write("ocr tick cursor=" + point.X + "," + point.Y + " overlay=" + bounds.Value);
        Rectangle screen = Screen.PrimaryScreen.Bounds;
        bool confirmScan = CandidatePending;
        int cursorDx = point.X - candidateCursorX;
        int cursorDy = point.Y - candidateCursorY;
        // A pending candidate is confirmed on a compact fresh capture around its zone line instead of
        // the whole cursor crop; the full crop stays as a safety-net fallback below.
        Rectangle capture = confirmScan ? TooltipArea(candidateRect, screen) : CaptureArea(point.X, point.Y, screen);
        Stopwatch sw = PortalLog.Enabled ? Stopwatch.StartNew() : null;
        List<OcrWord> words = current.Recognize(capture);
        long primaryMs = sw != null ? sw.ElapsedMilliseconds : 0;
        if (words == null)
        {
            PortalLog.Write("ocr null");
            DisposeWorker();
            return;
        }
        List<OcrWord> allWords = words;
        PortalHit found = MatchZone(allWords, bounds.Value, point.X, point.Y);
        long binMs = 0;
        // Compact confirmation mismatched (or missed): re-read the cached compact crop with the bright
        // bold-white filter first (threshold 210), before spending the ru-RU pass or full-crop fallback.
        if (confirmScan && (found == null || !SameCandidate(found, cursorDx, cursorDy)))
        {
            long confirmBinStart = sw != null ? sw.ElapsedMilliseconds : 0;
            allWords = AppendBinarized(current, allWords, capture, bounds.Value, point.X, point.Y, confirmBinStart, sw, ref found, ref binMs);
            if (allWords == null)
            {
                PortalLog.Write("ocr bin null");
                DisposeWorker();
                return;
            }
        }
        // Discovery: when the primary reading already shows a portal header but no zone line, recover
        // the bold white zone line from the cached frame BEFORE the ru-RU pass. Once bin has found the
        // zone, the ru-RU pass below reads the compact TooltipArea(found.Rect) instead of the whole
        // cursor crop (~35 ms bin + small ru ROI, instead of a 190-380 ms full-crop ru pass that found
        // nothing followed by bin), while the timer ("Закроется через …") is still read by that ru pass.
        bool headerBinDone = false;
        Rectangle headerBinArea = Rectangle.Empty;
        if (!confirmScan && found == null)
        {
            Rectangle headerArea = HeaderZoneArea(allWords, bounds.Value, capture);
            if (!headerArea.IsEmpty)
            {
                long binStart = sw != null ? sw.ElapsedMilliseconds : 0;
                allWords = AppendBinarized(current, allWords, headerArea, bounds.Value, point.X, point.Y, binStart, sw, ref found, ref binMs);
                if (allWords == null)
                {
                    PortalLog.Write("ocr bin null");
                    DisposeWorker();
                    return;
                }
                headerBinDone = true;
                headerBinArea = headerArea;
            }
        }
        long ruMs = 0;
        if (current.HasSecondary && NeedsCyrillicPass(allWords, found, confirmScan, cursorDx, cursorDy, bounds.Value))
        {
            long ruStart = sw != null ? sw.ElapsedMilliseconds : 0;
            Rectangle roi;
            if (confirmScan && candidateRect.Width > 0)
            {
                // Confirmation: reproduce the candidate in the fresh compact crop; an Avalon timer is
                // read from the strip under the zone line, everything else from the tooltip area.
                roi = found != null && found.Kind == "avalon"
                    ? TimerArea(candidateRect, screen)
                    : TooltipArea(candidateRect, screen);
            }
            else if (found != null)
            {
                // A resolved Avalon zone only lacks the accurate Cyrillic closing timer; an unresolved
                // reading re-checks the area around the zone-like line that the primary pass saw.
                roi = found.Kind == "avalon" ? TimerArea(found.Rect, screen) : TooltipArea(found.Rect, screen);
            }
            else
            {
                Rectangle zoneArea = CyrillicZoneArea(allWords, bounds.Value);
                roi = zoneArea.IsEmpty ? capture : zoneArea;
            }
            List<OcrWord> cyr = current.RecognizeCyrillic(roi, NextLineOffset(allWords));
            if (cyr == null)
            {
                PortalLog.Write("ocr ru null");
                DisposeWorker();
                return;
            }
            if (sw != null) ruMs = sw.ElapsedMilliseconds - ruStart;
            if (cyr.Count > 0)
            {
                var combined = new List<OcrWord>(allWords.Count + cyr.Count);
                combined.AddRange(allWords);
                combined.AddRange(cyr);
                allWords = combined;
                found = MatchZone(combined, bounds.Value, point.X, point.Y);
            }
        }
        // Targeted bright-line recovery on the cached frame (no new screenshot): threshold 210 isolates
        // the bold white zone line. On discovery it verifies/repairs the first reading under a portal
        // header over a small ROI below that header instead of re-reading the whole cursor crop. Runs
        // after the ru-RU pass only when the pre-ru bin was not possible or did not settle it: the
        // header became visible only after ru, or the first discovery scan verifies a primary hit
        // (hoverScans == 0). A pre-ru bin that already resolved the zone is not repeated; one that found
        // nothing is retried once only if ru moved the header box to a different ROI.
        if (!confirmScan)
        {
            Rectangle headerArea = Rectangle.Empty;
            bool needHeaderBin = !headerBinDone && (found == null || hoverScans == 0);
            if (!needHeaderBin && headerBinDone && found == null)
            {
                headerArea = HeaderZoneArea(allWords, bounds.Value, capture);
                needHeaderBin = !headerArea.IsEmpty && headerArea != headerBinArea;
            }
            if (needHeaderBin)
            {
                if (headerArea.IsEmpty) headerArea = HeaderZoneArea(allWords, bounds.Value, capture);
                if (!headerArea.IsEmpty)
                {
                    long binStart = sw != null ? sw.ElapsedMilliseconds : 0;
                    allWords = AppendBinarized(current, allWords, headerArea, bounds.Value, point.X, point.Y, binStart, sw, ref found, ref binMs);
                    if (allWords == null)
                    {
                        PortalLog.Write("ocr bin null");
                        DisposeWorker();
                        return;
                    }
                }
            }
        }
        long fallbackMs = 0;
        // Compact confirmation missed the candidate: retry on the full cursor crop before rejecting it,
        // so the confirmation gate behaves as before when the tooltip was clipped or shifted.
        if (confirmScan && (found == null || !SameCandidate(found, cursorDx, cursorDy)))
        {
            long fallbackStart = sw != null ? sw.ElapsedMilliseconds : 0;
            Rectangle fullCapture = CaptureArea(point.X, point.Y, screen);
            List<OcrWord> fullWords = current.Recognize(fullCapture);
            if (fullWords == null)
            {
                PortalLog.Write("ocr null");
                DisposeWorker();
                return;
            }
            allWords = fullWords;
            found = MatchZone(allWords, bounds.Value, point.X, point.Y);
            if (current.HasSecondary && (found == null || !SameCandidate(found, cursorDx, cursorDy)))
            {
                Rectangle roi2 = found != null ? TooltipArea(found.Rect, screen) : fullCapture;
                List<OcrWord> cyr2 = current.RecognizeCyrillic(roi2, NextLineOffset(allWords));
                if (cyr2 == null)
                {
                    PortalLog.Write("ocr ru null");
                    DisposeWorker();
                    return;
                }
                if (cyr2.Count > 0)
                {
                    var combined2 = new List<OcrWord>(allWords.Count + cyr2.Count);
                    combined2.AddRange(allWords);
                    combined2.AddRange(cyr2);
                    allWords = combined2;
                    found = MatchZone(combined2, bounds.Value, point.X, point.Y);
                }
            }
            if (sw != null) fallbackMs = sw.ElapsedMilliseconds - fallbackStart;
            capture = fullCapture;
        }
        int wordCount = allWords.Count;
        // The plain en-US (plus conditional ru-RU) readings cover the common case, so the extra full pass
        // (two binarized re-reads of the cached frame) is only needed when the tooltip is not resolved
        // yet, or an Avalon portal has no closing timer yet on the first scan. Skipping it on a hit keeps
        // the hover-to-card path at a single OCR request (and avoids a second one on confirmation).
        // A pending candidate whose plain reading failed this time must still get the full pass: the
        // first scan may have found it only there, and without it the confirmation scan would reject a
        // real tooltip just because the plain re-read was noisy.
        bool needFull = found == null
            ? (CandidatePending || NeedsFullPass(allWords, bounds.Value, hoverScans == 0))
            : (hoverScans == 0 && found.Kind == "avalon" && found.ClosesInMs <= 0);
        long fullMs = 0;
        if (needFull)
        {
            long fullStart = sw != null ? sw.ElapsedMilliseconds : 0;
            List<OcrWord> extra = current.RecognizeFull(NextLineOffset(allWords));
            if (extra == null)
            {
                PortalLog.Write("ocr full null");
                DisposeWorker();
                return;
            }
            if (extra.Count > 0)
            {
                var combined = new List<OcrWord>(allWords.Count + extra.Count);
                combined.AddRange(allWords);
                combined.AddRange(extra);
                allWords = combined;
                wordCount = combined.Count;
                found = MatchZone(combined, bounds.Value, point.X, point.Y);
            }
            if (sw != null) fullMs = sw.ElapsedMilliseconds - fullStart;
        }
        if (PortalLog.Enabled && sw != null)
        {
            PortalLog.Write("ocr timing primary=" + primaryMs + "ms ru=" + ruMs + "ms bin=" + binMs + "ms fallback=" + fallbackMs + "ms full=" + fullMs + "ms total=" + sw.ElapsedMilliseconds + "ms capture=" + RectLabel(capture) + " confirm=" + confirmScan);
        }
        PortalLog.Write("ocr words=" + wordCount + " found=" + (found == null ? "" : found.Kind + ":" + found.Zone + "@" + RectLabel(found.Rect)) + (found != null && found.ClosesInMs > 0 ? " closes=" + found.ClosesInMs : ""));
        hoverScans++;
        if (found != null)
        {
            if (CandidatePending && SameCandidate(found, point.X - candidateCursorX, point.Y - candidateCursorY))
            {
                ConfirmCandidate(found);
            }
            else
            {
                if (CandidatePending)
                {
                    // The next pass saw a different zone/kind or the zone line moved on screen: the first
                    // hit was a transient flash (world scrolling under the cursor), so it is not published.
                    string reason = found.Zone != candidateZone || found.Kind != candidateKind ? "different-hit" : "unstable";
                    PortalLog.Write("candidate rejected: " + reason + " prev=" + candidateKind + ":" + candidateZone + "@" + RectLabel(candidateRect) + " next=" + found.Kind + ":" + found.Zone + "@" + RectLabel(found.Rect));
                }
                SetCandidate(found, now, point.X, point.Y);
            }
        }
        else
        {
            if (CandidatePending)
            {
                PortalLog.Write("candidate rejected: not-confirmed " + candidateKind + ":" + candidateZone + "@" + RectLabel(candidateRect));
                ClearCandidate();
            }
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
            int gap = hoverScans == 1 ? 40 : (hoverScans == 2 ? 110 : 220);
            nextScanTick = unchecked(Environment.TickCount + gap);
        }
    }

    private bool CandidatePending { get { return candidateZone.Length > 0; } }

    private void SetCandidate(PortalHit hit, int now, int cursorXPos, int cursorYPos)
    {
        candidateZone = hit.Zone;
        candidateKind = hit.Kind;
        candidateClosesInMs = hit.ClosesInMs;
        candidateRect = hit.Rect;
        candidateCursorX = cursorXPos;
        candidateCursorY = cursorYPos;
        nextScanTick = unchecked(now + ConfirmIntervalMs);
        PortalLog.Write("candidate " + candidateKind + ":" + candidateZone + "@" + RectLabel(candidateRect) + " closes=" + candidateClosesInMs + " confirm-in=" + ConfirmIntervalMs + "ms");
    }

    private void ClearCandidate()
    {
        candidateZone = "";
        candidateKind = "";
        candidateClosesInMs = 0;
        candidateRect = Rectangle.Empty;
        candidateCursorX = 0;
        candidateCursorY = 0;
    }

    private bool SameCandidate(PortalHit hit, int cursorDx, int cursorDy)
    {
        if (hit.Zone != candidateZone || hit.Kind != candidateKind) return false;
        // The capture crop is anchored to the cursor, so compare the zone line in cursor-relative
        // coordinates: a small cursor jitter shifts both the crop and the absolute OCR rect equally.
        return Math.Abs((hit.Rect.Left - cursorDx) - candidateRect.Left) <= StableTolerancePx &&
            Math.Abs((hit.Rect.Top - cursorDy) - candidateRect.Top) <= StableTolerancePx;
    }

    private bool NeedsCyrillicPass(List<OcrWord> words, PortalHit found, bool confirmScan, int cursorDx, int cursorDy, Rectangle overlay)
    {
        if (confirmScan)
        {
            // The closing timer comes from the pending candidate; a Cyrillic re-read is only needed when
            // the primary pass did not reproduce the candidate or when an Avalon timer was read without
            // a recognized closing hint (on a Russian/Ukrainian tooltip the en-US pass can turn
            // "5 ч 24 м" into a partial "24 m").
            if (found == null || !SameCandidate(found, cursorDx, cursorDy)) return true;
            return found.Kind == "avalon" && !HasClosingHintReading(words, found.Rect, overlay);
        }
        if (found == null)
        {
            // Discovery without a hit: the en-US pass may have read the zone line but mangled a
            // Cyrillic/Ukrainian portal header above it ("nyrewecrue B"). Request the ru-RU pass only
            // when the primary words already contain a known zone name; empty map/HUD frames skip it.
            return !CyrillicZoneArea(words, overlay).IsEmpty;
        }
        // Discovery: on the Russian client the Avalon tooltip header and closing line are Cyrillic
        // ("Путь Авалона в ...", "Запрется через ...") and the en-US pass reads them as Latin lookalikes
        // without a closing hint word. When no closing hint was read next to the zone line, ask for the
        // ru-RU pass on the cached frame to recover the accurate header/timer.
        if (found.Kind == "avalon" && !HasClosingHintReading(words, found.Rect, overlay)) return true;
        return false;
    }

    // Compact ROI around a zone-like line read by the primary pass when no portal hit was resolved yet:
    // the ru-RU pass re-reads the header above / timer below that line on the cached frame.
    private Rectangle CyrillicZoneArea(List<OcrWord> words, Rectangle overlay)
    {
        if (words == null || words.Count == 0) return Rectangle.Empty;
        List<OcrLine> lines = BuildLines(words, overlay);
        for (int i = 0; i < lines.Count; i++)
        {
            OcrLine line = lines[i];
            int distance;
            if (matcher.MatchLine(line.Texts, out distance) != null) return TooltipArea(LineRect(line), Screen.PrimaryScreen.Bounds);
            if (worldMatcher.Count > 0)
            {
                bool fuzzy;
                if (worldMatcher.MatchWholeLine(line.Texts, out fuzzy) != null) return TooltipArea(LineRect(line), Screen.PrimaryScreen.Bounds);
                if (worldMatcher.FindInLine(line.Texts, out fuzzy) != null) return TooltipArea(LineRect(line), Screen.PrimaryScreen.Bounds);
            }
        }
        return Rectangle.Empty;
    }

    private bool HasClosingHintReading(List<OcrWord> words, Rectangle zoneRect, Rectangle overlay)
    {
        if (words == null || words.Count == 0) return false;
        List<OcrLine> lines = BuildLines(words, overlay);
        int height = Math.Max(zoneRect.Height, 1);
        int marginX = Math.Max(height * 6, 80);
        int maxGap = Math.Max(height * 9, 120);
        for (int i = 0; i < lines.Count; i++)
        {
            OcrLine line = lines[i];
            if (line.Bottom < zoneRect.Top - maxGap || line.Top > zoneRect.Bottom + maxGap) continue;
            if (line.Right < zoneRect.Left - marginX || line.Left > zoneRect.Right + marginX) continue;
            if (HasClosingHint(LineText(line))) return true;
        }
        return false;
    }

    // Compact ROI around a detected zone line: margins cover the portal header above, the closing
    // timer / support line below, horizontal header overhang and the stability/jitter tolerance.
    // Used for the confirmation capture and for the secondary ru-RU pass over the cached frame.
    private static Rectangle TooltipArea(Rectangle zoneRect, Rectangle screen)
    {
        int lineH = Math.Max(zoneRect.Height, 12);
        int padX = Math.Max(lineH * 8, 120) + StableTolerancePx;
        int padTop = Math.Max(lineH * 6, 80) + StableTolerancePx;
        int padBottom = Math.Max(lineH * 10, 150) + StableTolerancePx;
        int left = Math.Max(screen.Left, zoneRect.Left - padX);
        int top = Math.Max(screen.Top, zoneRect.Top - padTop);
        int right = Math.Min(screen.Right, zoneRect.Right + padX);
        int bottom = Math.Min(screen.Bottom, zoneRect.Bottom + padBottom);
        if (right - left < 8) right = Math.Min(screen.Right, left + 8);
        if (bottom - top < 8) bottom = Math.Min(screen.Bottom, top + 8);
        return new Rectangle(left, top, Math.Max(8, right - left), Math.Max(8, bottom - top));
    }

    // Compact ROI below an Avalon zone line: the Cyrillic closing timer ("Закроется через 5 ч 24 м",
    // "Зачиниться через …") sits under the bold zone line, so the ru-RU pass does not need the whole
    // tooltip box (header/icon/bar) to read it.
    private static Rectangle TimerArea(Rectangle zoneRect, Rectangle screen)
    {
        int lineH = Math.Max(zoneRect.Height, 12);
        int padX = Math.Max(lineH * 10, 150);
        int left = Math.Max(screen.Left, zoneRect.Left - padX);
        int top = Math.Max(screen.Top, zoneRect.Top);
        int right = Math.Min(screen.Right, zoneRect.Right + padX);
        int bottom = Math.Min(screen.Bottom, zoneRect.Bottom + Math.Max(lineH * 8, 110));
        if (right - left < 8) right = Math.Min(screen.Right, left + 8);
        if (bottom - top < 8) bottom = Math.Min(screen.Bottom, top + 8);
        return new Rectangle(left, top, Math.Max(8, right - left), Math.Max(8, bottom - top));
    }

    // Small region under a recognized portal header that contains the bold zone line. Used for the
    // targeted binarized recovery pass instead of re-reading the whole cursor crop.
    private Rectangle HeaderZoneArea(List<OcrWord> words, Rectangle overlay, Rectangle capture)
    {
        if (words == null || words.Count == 0) return Rectangle.Empty;
        List<OcrLine> lines = BuildLines(words, overlay);
        OcrLine header = null;
        for (int i = 0; i < lines.Count; i++)
        {
            if (HasPortalHeaderWord(lines[i])) { header = lines[i]; break; }
        }
        if (header == null) return Rectangle.Empty;
        int h = Math.Max(header.MaxHeight, 12);
        int left = Math.Max(capture.Left, header.Left - Math.Max(h * 3, 36));
        int top = Math.Max(capture.Top, header.Top - Math.Max(h, 16));
        int right = Math.Min(capture.Right, Math.Max(header.Right + Math.Max(h * 8, 110), header.Left + Math.Max(h * 24, 320)));
        int bottom = Math.Min(capture.Bottom, header.Top + Math.Max(h * 9, 120));
        if (right - left < 8 || bottom - top < 8) return Rectangle.Empty;
        return new Rectangle(left, top, right - left, bottom - top);
    }

    // Targeted bright-line recovery on the cached frame: reads the bright bold white zone line in the
    // given ROI after binarize threshold 210 and merges the words into the current scan. Returns the
    // combined word list (the input list when bin read nothing), or null when the OCR worker died so
    // the caller disposes it and aborts the tick. Adds the bin time to binMs when the stopwatch runs.
    private List<OcrWord> AppendBinarized(OcrWorker current, List<OcrWord> words, Rectangle area, Rectangle overlay, int cursorX, int cursorY, long binStart, Stopwatch sw, ref PortalHit found, ref long binMs)
    {
        List<OcrWord> binWords = current.RecognizeBinarized(area, NextLineOffset(words));
        if (sw != null) binMs += sw.ElapsedMilliseconds - binStart;
        if (binWords == null) return null;
        if (binWords.Count == 0) return words;
        var combined = new List<OcrWord>(words.Count + binWords.Count);
        combined.AddRange(words);
        combined.AddRange(binWords);
        found = MatchZone(combined, overlay, cursorX, cursorY);
        return combined;
    }

    private void ConfirmCandidate(PortalHit found)
    {
        int closes = found.ClosesInMs > 0 ? found.ClosesInMs : candidateClosesInMs;
        PortalLog.Write("confirmed " + found.Kind + ":" + found.Zone + "@" + RectLabel(found.Rect) + " closes=" + closes + " (candidate " + candidateKind + ":" + candidateZone + "@" + RectLabel(candidateRect) + ")");
        ClearCandidate();
        hoverScans = MaxHoverScans;
        nextScanTick = 0;
        missTicks = 0;
        bool samePortal = found.Zone == currentZone && found.Kind == currentKind;
        if (!samePortal) currentClosesInMs = 0;
        if (closes > 0) currentClosesInMs = closes;
        currentZone = found.Zone;
        currentKind = found.Kind;
        PublishIfChanged();
    }

    private static string RectLabel(Rectangle rect)
    {
        return rect.X + "," + rect.Y + " " + rect.Width + "x" + rect.Height;
    }

    private bool NeedsFullPass(List<OcrWord> words, Rectangle overlay, bool firstScan)
    {
        // The full-frame binarized pass is only a recovery for tooltip-like text the targeted passes
        // could not resolve: a portal header word or a closing hint was read, yet no zone matched.
        // Plain zone names on HUD labels / top-center banners used to trigger it on every scan even
        // though they are rejected anyway (no header, far from cursor), so they are ignored here.
        if (words == null || words.Count == 0) return false;
        List<OcrLine> lines = BuildLines(words, overlay);
        for (int i = 0; i < lines.Count; i++)
        {
            OcrLine line = lines[i];
            if (HasPortalHeaderWord(line)) return true;
            if (HasClosingHint(LineText(line))) return true;
        }
        return false;
    }

    private static int NextLineOffset(List<OcrWord> words)
    {
        int max = -1;
        if (words != null)
        {
            for (int i = 0; i < words.Count; i++)
            {
                if (words[i].Line > max) max = words[i].Line;
            }
        }
        return max + 1;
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
        ClearCandidate();
        cursorX = int.MinValue;
        cursorY = int.MinValue;
        currentZone = "";
        currentKind = "";
        currentClosesInMs = 0;
        postedZone = "";
        postedKind = "";
        postedClosesInMs = 0;
        missTicks = 0;
        hoverScans = 0;
        nextScanTick = 0;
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
        // Right/bottom margins cover the widest tooltip (longest world zone names are ~23 chars and the
        // box opens to the right of the cursor; 360 px clipped their tail). Scale 3 gives 2580x1920,
        // still far below OcrEngine.MaxImageDimension (10000).
        int width = Math.Min(860, screen.Width);
        int height = Math.Min(640, screen.Height);
        int left = cursorX - 420;
        int top = cursorY - 230;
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
        // Screen bounding box of the OCR line the zone name was read from (used for the stability check
        // between the candidate pass and the confirmation pass; never sent to the server).
        public readonly Rectangle Rect;
        public PortalHit(string zone, string kind, int closesInMs, Rectangle rect)
        {
            Zone = zone;
            Kind = kind;
            ClosesInMs = closesInMs;
            Rect = rect;
        }
    }

    private static Rectangle LineRect(OcrLine line)
    {
        return new Rectangle(line.Left, line.Top, Math.Max(1, line.Right - line.Left), Math.Max(1, line.Bottom - line.Top));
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

    private List<OcrLine> BuildLines(List<OcrWord> words, Rectangle overlay)
    {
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
        return lines;
    }

    private PortalHit MatchZone(List<OcrWord> words, Rectangle overlay, int cursorX, int cursorY)
    {
        if (words.Count == 0 || (matcher.Count == 0 && worldMatcher.Count == 0)) return null;
        List<OcrLine> lines = BuildLines(words, overlay);
        // Avalon zones: only the portal tooltip counts (a bold zone line under a localized portal header).
        // Current-zone banners and the minimap HUD label have no such header and must be ignored.
        // Ordinary world zones: either the destination under a portal header, or the heading of the
        // world-map tooltip that opens next to the hovered zone marker.
        string portalOrdinary = null;
        int portalOrdinaryIndex = -1;
        string mapTooltip = null;
        Rectangle mapTooltipRect = Rectangle.Empty;
        // Several OCR passes can read the same tooltip in one scan (plain, ru, binarized). Pick the
        // best-weighted Avalon zone reading across all lines instead of the first one, so a noisy plain
        // reading ("FynItos-AhJ?um" -> wrong fuzzy name) cannot shadow the clean bright-line reading.
        string bestAvalon = null;
        int bestAvalonDistance = int.MaxValue;
        int bestAvalonIndex = -1;
        for (int i = 0; i < lines.Count; i++)
        {
            OcrLine line = lines[i];
            // Portal destinations (Avalon roads and ordinary zones) now require a real localized portal
            // header word above the zone name. The old loose "any line above looks like a header" rule
            // turned chat lines / nameplates into fake portal tooltips while running.
            bool hasPortalHeader = HasPortalNamedHeader(lines, i);
            int hitDistance;
            string hit = matcher.MatchLine(line.Texts, out hitDistance);
            if (hit != null)
            {
                if (hasPortalHeader)
                {
                    if (bestAvalon == null || hitDistance < bestAvalonDistance)
                    {
                        bestAvalon = hit;
                        bestAvalonDistance = hitDistance;
                        bestAvalonIndex = i;
                    }
                    continue;
                }
                if (PortalLog.Enabled) PortalLog.Write("loose-header rejected avalon=[" + hit + "] text=[" + LineText(line) + "]");
            }
            if (portalOrdinary == null && hasPortalHeader)
            {
                bool worldFuzzy = false;
                string worldZone = worldMatcher.Count > 0 ? worldMatcher.FindInLine(line.Texts, out worldFuzzy) : null;
                int matchedIndex = i;
                string matchedRaw = LineText(line);
                if (worldZone == null && worldMatcher.Count > 0)
                {
                    // The destination can wrap over two OCR lines ("Glacierfall" / "Passage").
                    int next = NextTooltipLine(lines, i);
                    if (next >= 0)
                    {
                        var joined = new List<string>(line.Texts);
                        joined.AddRange(lines[next].Texts);
                        worldFuzzy = false;
                        string joinedZone = worldMatcher.FindInLine(joined, out worldFuzzy);
                        if (joinedZone != null)
                        {
                            worldZone = joinedZone;
                            matchedIndex = next;
                            matchedRaw = matchedRaw + " " + LineText(lines[next]);
                        }
                    }
                }
                if (worldZone != null)
                {
                    portalOrdinary = worldZone;
                    portalOrdinaryIndex = matchedIndex;
                    PortalLog.Write("portal dest raw=[" + matchedRaw + "] normalized=[" + WorldZoneMatcher.NormalizeText(matchedRaw) + "] zone=[" + worldZone + "] fuzzy=" + worldFuzzy);
                    PortalLog.Write("portal destination zone=[" + worldZone + "] fuzzy=" + worldFuzzy + " line=" + matchedRaw);
                }
                else
                {
                    // Under an explicit portal header the destination must be a known zone name. Try a wider
                    // fuzzy search (strict uniqueness gap) and never post raw OCR text to the overlay.
                    string wideZone;
                    string wideKind;
                    int wideDistance;
                    TryWideZone(line.Texts, out wideZone, out wideKind, out wideDistance);
                    int wideIndex = i;
                    string wideRaw = matchedRaw;
                    int next = NextTooltipLine(lines, i);
                    if (next >= 0)
                    {
                        var joined = new List<string>(line.Texts);
                        joined.AddRange(lines[next].Texts);
                        string joinedZone;
                        string joinedKind;
                        int joinedDistance;
                        TryWideZone(joined, out joinedZone, out joinedKind, out joinedDistance);
                        if (joinedZone != null && joinedDistance <= wideDistance)
                        {
                            wideZone = joinedZone;
                            wideKind = joinedKind;
                            wideDistance = joinedDistance;
                            wideIndex = next;
                            wideRaw = matchedRaw + " " + LineText(lines[next]);
                        }
                    }
                    if (wideZone != null && wideKind == "avalon")
                    {
                        PortalLog.Write("portal dest raw=[" + wideRaw + "] normalized=[" + WorldZoneMatcher.NormalizeText(wideRaw) + "] zone=[" + wideZone + "] fuzzy=wide-avalon dist=" + wideDistance);
                        return new PortalHit(wideZone, "avalon", ReadClosesInMs(lines, wideIndex, lines[wideIndex].MaxHeight), LineRect(lines[wideIndex]));
                    }
                    if (wideZone != null && wideKind == "ordinary")
                    {
                        portalOrdinary = wideZone;
                        portalOrdinaryIndex = wideIndex;
                        PortalLog.Write("portal dest raw=[" + wideRaw + "] normalized=[" + WorldZoneMatcher.NormalizeText(wideRaw) + "] zone=[" + wideZone + "] fuzzy=wide dist=" + wideDistance);
                        PortalLog.Write("portal destination zone=[" + wideZone + "] fuzzy=wide dist=" + wideDistance + " line=" + wideRaw);
                    }
                    else if (!HasClosingHint(matchedRaw) && !HasPortalHeaderWord(line))
                    {
                        PortalLog.Write("portal dest unresolved raw=[" + matchedRaw + "] normalized=[" + WorldZoneMatcher.NormalizeText(matchedRaw) + "]");
                    }
                }
            }
            else if (!hasPortalHeader && PortalLog.Enabled && worldMatcher.Count > 0)
            {
                // Diagnostic only: a world zone name without a real portal header word (what the old
                // loose header rule would have accepted as a portal destination).
                bool looseFuzzy = false;
                string looseZone = worldMatcher.FindInLine(line.Texts, out looseFuzzy);
                if (looseZone != null && HasTooltipHeader(lines, i))
                    PortalLog.Write("loose-header rejected ordinary=[" + looseZone + "] text=[" + LineText(line) + "]");
            }
            if (mapTooltip == null && worldMatcher.Count > 0)
            {
                bool wholeFuzzy = false;
                string wholeZone = worldMatcher.MatchWholeLine(line.Texts, out wholeFuzzy);
                if (wholeZone != null)
                {
                    string reason = CheckWorldTooltip(lines, i, cursorX, cursorY);
                    string where = " line=" + line.Left + ".." + line.Right + "," + line.Top + ".." + line.Bottom + " text=[" + LineText(line) + "]";
                    if (reason == null)
                    {
                        mapTooltip = wholeZone;
                        mapTooltipRect = LineRect(line);
                        PortalLog.Write("world tooltip zone=[" + wholeZone + "] fuzzy=" + wholeFuzzy + where + " cursor=" + cursorX + "," + cursorY);
                    }
                    else
                    {
                        PortalLog.Write("world tooltip candidate zone=[" + wholeZone + "] rejected=" + reason + where + " cursor=" + cursorX + "," + cursorY);
                    }
                }
            }
        }
        if (bestAvalon != null) return new PortalHit(bestAvalon, "avalon", ReadClosesInMs(lines, bestAvalonIndex, lines[bestAvalonIndex].MaxHeight), LineRect(lines[bestAvalonIndex]));
        if (portalOrdinary != null) return new PortalHit(portalOrdinary, "ordinary", ReadClosesInMs(lines, portalOrdinaryIndex, lines[portalOrdinaryIndex].MaxHeight), LineRect(lines[portalOrdinaryIndex]));
        if (mapTooltip != null) return new PortalHit(mapTooltip, "ordinary", 0, mapTooltipRect);
        return null;
    }

    // The world-map tooltip opens right next to the hovered marker / cursor, so the heading must sit
    // tightly around the cursor. Distance is measured from the cursor to the heading's bounding box (not
    // its center): long zone names are wide, but the heading still starts next to the cursor.
    private const int TooltipCursorMaxDx = 140;
    private const int TooltipCursorMaxDy = 90;

    // Conservative heuristics for the world-map tooltip: its heading is the hovered zone name next to the
    // cursor, followed by at least one support line (tier/type/biome). Top-center zone banners, the minimap
    // label, chat lines and player nameplates must not trigger it.
    private static string CheckWorldTooltip(List<OcrLine> lines, int index, int cursorX, int cursorY)
    {
        OcrLine zone = lines[index];
        int gapX = cursorX < zone.Left ? zone.Left - cursorX : (cursorX > zone.Right ? cursorX - zone.Right : 0);
        int gapY = cursorY < zone.Top ? zone.Top - cursorY : (cursorY > zone.Bottom ? cursorY - zone.Bottom : 0);
        if (gapX > TooltipCursorMaxDx || gapY > TooltipCursorMaxDy) return "far-from-cursor";
        string ownText = LineText(zone);
        if (LooksLikeBannerMeta(ownText)) return "banner-meta-inline";
        if (HasDigits(ownText)) return "digits-inline";
        if (HasBannerMetaBeside(lines, index)) return "banner-meta-beside";
        if (IsTopCenterBanner(zone, cursorX, cursorY)) return "top-center-banner";
        if (HasLineAbove(lines, index)) return "not-top-line";
        if (!HasSupportBelow(lines, index)) return "no-support-line";
        return null;
    }

    private static bool HasDigits(string text)
    {
        if (string.IsNullOrEmpty(text)) return false;
        for (int i = 0; i < text.Length; i++)
        {
            if (text[i] >= '0' && text[i] <= '9') return true;
        }
        return false;
    }

    private static bool HasBannerMetaBeside(List<OcrLine> lines, int index)
    {
        OcrLine zone = lines[index];
        int height = Math.Max(zone.MaxHeight, 1);
        for (int i = 0; i < lines.Count; i++)
        {
            if (i == index) continue;
            OcrLine other = lines[i];
            int overlap = Math.Min(zone.Bottom, other.Bottom) - Math.Max(zone.Top, other.Top);
            int minHeight = Math.Max(1, Math.Min(height, Math.Max(other.MaxHeight, 1)));
            if (overlap * 2 < minHeight) continue;
            int gap = other.Left >= zone.Right ? other.Left - zone.Right : (zone.Left >= other.Right ? zone.Left - other.Right : 0);
            if (gap > height * 3) continue;
            if (LooksLikeBannerMeta(LineText(other))) return true;
        }
        return false;
    }

    private static bool LooksLikeBannerMeta(string text)
    {
        if (string.IsNullOrEmpty(text)) return false;
        var token = new StringBuilder();
        for (int i = 0; i <= text.Length; i++)
        {
            char c = i < text.Length ? char.ToLowerInvariant(text[i]) : ' ';
            if (char.IsLetterOrDigit(c)) { token.Append(c); continue; }
            if (token.Length == 0) continue;
            string word = token.ToString();
            token.Length = 0;
            if (IsRomanTierWord(word)) return true;
            if (word.StartsWith("region", StringComparison.Ordinal) || word.StartsWith("r\u00e9gion", StringComparison.Ordinal) ||
                word.StartsWith("regi\u00f3n", StringComparison.Ordinal) || word.StartsWith("regi\u00e3o", StringComparison.Ordinal) ||
                word.StartsWith("\u0440\u0435\u0433\u0438\u043e\u043d", StringComparison.Ordinal) || word.StartsWith("\u0440\u0435\u0433\u0456\u043e\u043d", StringComparison.Ordinal) ||
                word.StartsWith("zone", StringComparison.Ordinal) || word.StartsWith("zona", StringComparison.Ordinal) ||
                word.StartsWith("\u0437\u043e\u043d", StringComparison.Ordinal) || word.StartsWith("strefa", StringComparison.Ordinal) ||
                word.StartsWith("tier", StringComparison.Ordinal) || word.StartsWith("\u0442\u0438\u0440", StringComparison.Ordinal) ||
                word.StartsWith("\u0443\u0440\u043e\u0432\u0435\u043d", StringComparison.Ordinal) || word.StartsWith("stufe", StringComparison.Ordinal) ||
                word.StartsWith("nivel", StringComparison.Ordinal) || word.StartsWith("n\u00edvel", StringComparison.Ordinal) ||
                word.StartsWith("niveau", StringComparison.Ordinal) || word.StartsWith("livello", StringComparison.Ordinal) ||
                word.StartsWith("poziom", StringComparison.Ordinal)) return true;
        }
        return false;
    }

    private static bool IsRomanTierWord(string word)
    {
        if (string.IsNullOrEmpty(word) || word.Length > 4) return false;
        bool roman = false;
        for (int i = 0; i < word.Length; i++)
        {
            char c = word[i];
            if (c == 'i' || c == 'v' || c == 'x') { roman = true; continue; }
            if (c == 'l' || c == '1' || c == '|' || c == '!') continue;
            return false;
        }
        return roman;
    }

    // Zone-entry banner: a screen-relative top band (scales with resolution / UI scale, unlike the old
    // fixed 110 px threshold) plus horizontal centering (25% of screen width). A heading the cursor is
    // actually anchored at is kept, so a real tooltip opened in the top-center area is not discarded.
    private static bool IsTopCenterBanner(OcrLine zone, int cursorX, int cursorY)
    {
        Rectangle screen = Screen.PrimaryScreen.Bounds;
        int band = Math.Max(140, screen.Height / 5);
        if (zone.Top >= screen.Top + band) return false;
        int centerX = (zone.Left + zone.Right) / 2;
        int screenCenterX = screen.Left + screen.Width / 2;
        if (Math.Abs(centerX - screenCenterX) > Math.Max(240, screen.Width / 4)) return false;
        int anchorDx = Math.Abs(cursorX - centerX);
        int anchorDy = Math.Abs(cursorY - (zone.Top + zone.Bottom) / 2);
        if (anchorDx <= TooltipCursorMaxDx && anchorDy <= TooltipCursorMaxDy) return false;
        return true;
    }

    private static bool HasLineAbove(List<OcrLine> lines, int index)
    {
        OcrLine zone = lines[index];
        int height = Math.Max(zone.MaxHeight, 1);
        for (int i = 0; i < lines.Count; i++)
        {
            if (i == index) continue;
            OcrLine other = lines[i];
            int overlap = Math.Min(zone.Bottom, other.Bottom) - Math.Max(zone.Top, other.Top);
            int minHeight = Math.Max(1, Math.Min(height, Math.Max(other.MaxHeight, 1)));
            if (overlap * 2 >= minHeight) continue; // duplicate reading of the same visual line
            if (other.Bottom > zone.Top + height / 3) continue; // not clearly above
            if (zone.Top - other.Bottom > height * 3 / 2) continue; // too far above to belong to the tooltip
            if (other.Right <= zone.Left || other.Left >= zone.Right) continue; // no horizontal overlap
            return true;
        }
        return false;
    }

    private static bool HasSupportBelow(List<OcrLine> lines, int index)
    {
        OcrLine zone = lines[index];
        int height = Math.Max(zone.MaxHeight, 1);
        string zoneNorm = OcrTextMap.Normalize(LineText(zone));
        for (int i = 0; i < lines.Count; i++)
        {
            if (i == index) continue;
            OcrLine other = lines[i];
            int overlap = Math.Min(zone.Bottom, other.Bottom) - Math.Max(zone.Top, other.Top);
            int minHeight = Math.Max(1, Math.Min(height, Math.Max(other.MaxHeight, 1)));
            if (overlap * 2 >= minHeight) continue; // duplicate reading of the same visual line
            if (other.Top <= zone.Top + height / 2) continue; // support line starts below the heading
            if (other.Top - zone.Top > height * 22 / 10) continue; // within ~2.2 heading heights
            if (other.Right <= zone.Left || other.Left >= zone.Right) continue; // horizontal overlap
            string otherText = LineText(other);
            if (otherText.Length < 2) continue;
            // Another OCR pass reading of the heading itself (shifted bbox) is not a support line.
            if (zoneNorm.Length > 0 && OcrTextMap.Normalize(otherText) == zoneNorm) continue;
            return true;
        }
        return false;
    }

    // Loose "any line above" header check. Kept for diagnostics only (PortalLog "loose-header rejected");
    // it must not be used to accept a portal destination (that requires HasPortalNamedHeader).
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

    // Strict portal header: a localized portal/road/travel word (or an OCR-damaged "Avalon") directly above
    // the zone line. Only this counts for portal destinations; LooksLikePortalHeader is diagnostic-only.
    private static bool HasPortalNamedHeader(List<OcrLine> lines, int index)
    {
        OcrLine zone = lines[index];
        int zoneHeight = Math.Max(zone.MaxHeight, 1);
        for (int i = 0; i < lines.Count; i++)
        {
            if (i == index) continue;
            OcrLine header = lines[i];
            // OCR word boxes jitter by about one line height between crops/engines (e.g. the ru-RU
            // header box can dip into the bold zone line), so the header only has to start above the
            // zone line's middle and not spill far below it; exact bottom <= zone.Top was too strict.
            if (header.Top >= zone.Top + zoneHeight / 2) continue;
            if (header.Bottom > zone.Bottom + zoneHeight) continue;
            if (zone.Top - header.Bottom > zoneHeight * 2) continue;
            if (header.Right < zone.Left || header.Left > zone.Right) continue;
            if (HasPortalHeaderWord(header)) return true;
        }
        return false;
    }

    // Nearest OCR line directly under a tooltip line (continuation of a wrapped destination name).
    private static int NextTooltipLine(List<OcrLine> lines, int index)
    {
        OcrLine zone = lines[index];
        int height = Math.Max(zone.MaxHeight, 1);
        int best = -1;
        int bestGap = int.MaxValue;
        for (int i = 0; i < lines.Count; i++)
        {
            if (i == index) continue;
            OcrLine other = lines[i];
            if (other.Top <= zone.Top + height / 2) continue; // same visual line or above
            int gap = other.Top - zone.Bottom;
            if (gap < -height / 2 || gap > height * 2) continue; // too far below to belong to the tooltip
            if (other.Right <= zone.Left || other.Left >= zone.Right) continue; // no horizontal overlap
            string text = LineText(other);
            if (text.Length == 0 || text.Length > 24) continue;
            if (HasDigits(text) || HasPortalHeaderWord(other)) continue;
            if (gap < bestGap) { bestGap = gap; best = i; }
        }
        return best;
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

    private void TryWideZone(List<string> texts, out string zone, out string kind, out int distance)
    {
        zone = null;
        kind = null;
        distance = int.MaxValue;
        if (texts == null || texts.Count == 0) return;
        if (worldMatcher.Count > 0)
        {
            int d;
            string z = worldMatcher.FindWideInLine(texts, out d);
            if (z != null) { zone = z; kind = "ordinary"; distance = d; }
        }
        if (matcher.Count > 0)
        {
            int d;
            string z = matcher.FindWideInLine(texts, out d);
            if (z == null) return;
            if (zone == null) { zone = z; kind = "avalon"; distance = d; return; }
            if (d < distance) { zone = z; kind = "avalon"; distance = d; return; }
            if (d == distance) { zone = null; kind = null; distance = int.MaxValue; }
        }
    }

    private static readonly string[] PortalHeaderWords = {
        "avalon", "awalon", "авалон", "нестабильн", "нестабільн", "unstable", "instabil", "instable", "inestable",
        "instável", "instavel", "instvel", "instabile", "niestabiln", "karars", "портал", "portail", "portal", "portale",
        "путь", "пути", "путей", "шлях", "pfad", "chemin", "camino", "caminho", "sentiero",
        "travel", "reise", "reisen", "путешеств", "переход", "перемещ", "перехід", "подорож", "viaje", "viajar", "viagem",
        "voyage", "viaggio", "podr", "reizen", "trip"
    };

    private static readonly string[] PortalHeaderFoldedWords = BuildPortalHeaderFoldedWords();

    private static string[] BuildPortalHeaderFoldedWords()
    {
        var list = new List<string>();
        for (int i = 0; i < PortalHeaderWords.Length; i++)
        {
            string folded = FoldHeaderWord(PortalHeaderWords[i]);
            if (folded.Length < 4) continue;
            if (!list.Contains(folded)) list.Add(folded);
        }
        return list.ToArray();
    }

    // Canonical folded alphabet for portal header recognition: Cyrillic/Latin look-alikes and digits map
    // to one Latin class, so mixed-script OCR ("Пyть", "Аvалона") and pure look-alike readings
    // ("nytb ABOA0Ha B", "nyrb AaanoHa B") yield the same skeleton as "путь авалона" / "avalon".
    private static char FoldHeaderChar(char c)
    {
        switch (char.ToLowerInvariant(c))
        {
            case 'а': case 'a': case '4': return 'a';
            case 'б': case 'b': case 'в': case 'ь': case 'v': case '6': case '8': return 'b';
            case 'е': case 'ё': case 'e': case '3': return 'e';
            case 'к': case 'k': return 'k';
            case 'л': case 'l': case '1': case 'i': case 'j': case '!': case '|': return 'l';
            case 'м': case 'm': return 'm';
            case 'н': case 'п': case 'h': case 'n': return 'n';
            case 'о': case 'o': case '0': return 'o';
            case 'р': case 'p': return 'p';
            case 'с': case 'c': return 'c';
            case 'т': case 't': return 't';
            case 'у': case 'y': return 'y';
            case 'х': case 'x': return 'x';
            case 'ш': case 'w': return 'w';
            case 'и': case 'й': case 'u': return 'u';
            case '5': return 's';
        }
        char lower = char.ToLowerInvariant(c);
        if (lower >= 'a' && lower <= 'z') return lower;
        return '\0';
    }

    private static string FoldHeaderWord(string text)
    {
        if (string.IsNullOrEmpty(text)) return "";
        var builder = new StringBuilder(text.Length);
        for (int i = 0; i < text.Length; i++)
        {
            char folded = FoldHeaderChar(text[i]);
            if (folded != '\0') builder.Append(folded);
        }
        return builder.ToString();
    }

    private static int HeaderEditDistance(string a, string b, int max)
    {
        if (a == null || b == null) return max + 1;
        if (Math.Abs(a.Length - b.Length) > max) return max + 1;
        int[] previous = new int[b.Length + 1];
        int[] current = new int[b.Length + 1];
        for (int j = 0; j <= b.Length; j++) previous[j] = j;
        for (int i = 1; i <= a.Length; i++)
        {
            current[0] = i;
            int rowMin = current[0];
            for (int j = 1; j <= b.Length; j++)
            {
                int cost = a[i - 1] == b[j - 1] ? 0 : 1;
                int value = Math.Min(Math.Min(previous[j] + 1, current[j - 1] + 1), previous[j - 1] + cost);
                current[j] = value;
                if (value < rowMin) rowMin = value;
            }
            if (rowMin > max) return max + 1;
            int[] swap = previous;
            previous = current;
            current = swap;
        }
        int result = previous[b.Length];
        return result <= max ? result : max + 1;
    }

    // OCR-damaged folded "путь" (nytb) / "авалон" (abalon): small edit distance on the folded skeleton.
    private static bool LooksLikeOcrHeaderFolded(string folded)
    {
        if (string.IsNullOrEmpty(folded)) return false;
        if (folded.Length == 4 && HeaderEditDistance(folded, "nytb", 1) <= 1) return true;
        if (folded.Length >= 5 && folded.Length <= 8 && folded[0] == 'a')
        {
            int d = Math.Min(HeaderEditDistance(folded, "abalon", 3), HeaderEditDistance(folded, "abalona", 3));
            if (d <= 2) return true;
            if (d <= 3 && folded.IndexOf('o') >= 0 && folded.IndexOf('n') >= 0) return true;
        }
        return false;
    }

    private static bool HasPortalHeaderWord(OcrLine line)
    {
        foreach (string text in line.Texts)
        {
            if (string.IsNullOrEmpty(text)) continue;
            var letters = new StringBuilder();
            for (int i = 0; i < text.Length; i++)
            {
                char lower = char.ToLowerInvariant(text[i]);
                if ((lower >= 'a' && lower <= 'z') || (lower >= 'а' && lower <= 'я') || lower == 'ё' ||
                    (lower >= '0' && lower <= '9')) letters.Append(lower);
            }
            string word = letters.ToString();
            if (word.Length >= 3)
            {
                for (int i = 0; i < PortalHeaderWords.Length; i++)
                {
                    if (word.IndexOf(PortalHeaderWords[i], StringComparison.Ordinal) >= 0) return true;
                }
                if (LooksLikeAvalonWord(word)) return true;
                if (LooksLikeOcrCyrillicHeaderWord(word)) return true;
            }
            string folded = FoldHeaderWord(text);
            if (folded.Length < 4) continue;
            for (int i = 0; i < PortalHeaderFoldedWords.Length; i++)
            {
                if (folded.IndexOf(PortalHeaderFoldedWords[i], StringComparison.Ordinal) >= 0) return true;
            }
            if (LooksLikeOcrHeaderFolded(folded)) return true;
        }
        return false;
    }

    // OCR-damaged spellings of "Avalon"/"Авалон" only ("Avaton", "Avalon", "Аволон", ...). Unrelated words
    // on 'a' (anyone, attack, available, ...) must never count as a portal header. The Cyrillic variants are
    // already covered by the "авалон"/"авол" needles, so only Latin "ava..." (length <= 8) is a fallback.
    private static bool LooksLikeAvalonWord(string word)
    {
        if (word.Length < 4 || word.Length > 12) return false;
        if (word.IndexOf("valon", StringComparison.Ordinal) >= 0) return true;
        if (word.IndexOf("валон", StringComparison.Ordinal) >= 0) return true;
        if (word.IndexOf("авол", StringComparison.Ordinal) >= 0) return true;
        if (word.Length <= 8 && word.StartsWith("ava", StringComparison.Ordinal)) return true;
        return false;
    }

    // The en-US OCR engine reads the Russian portal header "Путь Авалона в" as Latin lookalikes
    // ("nytb ABOJi0Ha B", "nyrb AaanoHa B"). The ru-RU secondary pass in overlay-ocr.ps1 normally
    // supplies the real Cyrillic words; these two tight shapes keep the tooltip working when the
    // Russian OCR language pack is not installed.
    private static readonly Regex OcrCyrillicPutWord = new Regex("^n[yu][trm4][b6s]$", RegexOptions.CultureInvariant);
    private static readonly Regex OcrCyrillicAvalonWord = new Regex("^a[bva][ao0](?:n|l|u|1|ji|ii|jl|li)[o0][hn][ao]$", RegexOptions.CultureInvariant);

    private static bool LooksLikeOcrCyrillicHeaderWord(string word)
    {
        if (string.IsNullOrEmpty(word)) return false;
        if (OcrCyrillicPutWord.IsMatch(word)) return true;
        if (OcrCyrillicAvalonWord.IsMatch(word)) return true;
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
        "закро", "закры", "закри", "запре", "зачин", "зачиня", "зачивает", "залиш", "остал", "остан", "оставш",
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
                    if (IsBetterClosesReading(candidateText, LineText(other))) near[j] = line;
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
        // Several passes can read the same line differently ("5 q 24m" vs "5ч24м"); prefer the
        // reading with more recognized duration tokens so 5ч 24м is not reduced to 24 minutes.
        int fallbackLimit = Math.Max(height * 4, 60);
        int bestMs = 0;
        int bestTokens = -1;
        int bestLength = -1;
        for (int i = 0; i < near.Count; i++)
        {
            OcrLine line = near[i];
            if (line.Top < zone.Bottom - height || line.Top > zone.Bottom + fallbackLimit) continue;
            string text = LineText(line);
            int ms = ParseClosesDuration(text);
            if (ms <= 0) continue;
            int tokens = DurationTokenCount(text);
            if (tokens > bestTokens || (tokens == bestTokens && text.Length > bestLength))
            {
                bestMs = ms;
                bestTokens = tokens;
                bestLength = text.Length;
            }
        }
        return bestMs > 0 ? Math.Min(bestMs, MaxClosesMs) : 0;
    }

    private static bool IsBetterClosesReading(string candidate, string current)
    {
        if (candidate == current) return false;
        int candidateTokens = DurationTokenCount(candidate);
        int currentTokens = DurationTokenCount(current);
        if (candidateTokens != currentTokens) return candidateTokens > currentTokens;
        int candidateHint = HasClosingHint(candidate) ? 1 : 0;
        int currentHint = HasClosingHint(current) ? 1 : 0;
        if (candidateHint != currentHint) return candidateHint > currentHint;
        return candidate.Length > current.Length;
    }

    // OCR sometimes fuses the unit letter with the digits that follow/precede it:
    // "1 д 03 ч" -> "1 доз ч" (Cyrillic д + о/з look-alike digits), "6 ч" -> "бч" (б for 6).
    // Split those compact forms back into <value><unit> pairs so the duration parser sees them.
    private static string NormalizeDurationText(string lower)
    {
        if (string.IsNullOrEmpty(lower)) return "";
        string text = Regex.Replace(lower, @"(?<![\u0430-\u044f\u0451a-z])([\u0434\u0447\u043c])([0-9\u043e\u0437o]{1,3})(?![\u0430-\u044f\u0451a-z])", delegate(Match m)
        {
            string digits = m.Groups[2].Value.Replace('\u043e', '0').Replace('o', '0').Replace('\u0437', '3');
            return m.Groups[1].Value + " " + digits;
        });
        text = Regex.Replace(text, @"(?<![\u0430-\u044f\u0451a-z])[\u0431b]([\u0447\u043c\u0434\u0441])(?![\u0430-\u044f\u0451a-z])", delegate(Match m)
        {
            return "6" + m.Groups[1].Value;
        });
        return text;
    }

    private static int DurationTokenCount(string text)
    {
        if (string.IsNullOrEmpty(text)) return 0;
        string lower = NormalizeDurationText(text.ToLowerInvariant());
        int count = 0;
        MatchCollection matches = DurationTokenPattern.Matches(lower);
        for (int i = 0; i < matches.Count; i++)
        {
            int value;
            if (!int.TryParse(matches[i].Groups[1].Value, out value) || value <= 0) continue;
            if (DurationUnitMs(matches[i].Groups[2].Value) <= 0) continue;
            count++;
        }
        if (count == 0 && ClockPattern.Match(lower).Success) count = 1;
        return count;
    }

    private static int ParseClosesDuration(string text)
    {
        if (string.IsNullOrEmpty(text)) return 0;
        string lower = NormalizeDurationText(text.ToLowerInvariant());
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
            // "н" is a common OCR misread of the Cyrillic minute unit "м" on small timer text ("01 н").
            case "м": case "н": case "мин": case "минута": case "минуты": case "минут":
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

    private void LoadWorldZones()
    {
        try
        {
            if (string.IsNullOrEmpty(worldZonesPath) || !File.Exists(worldZonesPath)) return;
            string json = File.ReadAllText(worldZonesPath, Encoding.UTF8);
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
                SkipWhitespace(json, ref i);
                if (key == "zones" && i < json.Length && json[i] == '[') ReadWorldZoneList(json, ref i);
                else SkipJsonValue(json, ref i);
                SkipWhitespace(json, ref i);
                if (i < json.Length && json[i] == ',') i++;
            }
        }
        catch { }
    }

    private void ReadWorldZoneList(string json, ref int index)
    {
        if (index >= json.Length || json[index] != '[') return;
        index++;
        while (index < json.Length)
        {
            SkipWhitespace(json, ref index);
            if (index >= json.Length) return;
            if (json[index] == ']') { index++; return; }
            if (json[index] == ',') { index++; continue; }
            if (json[index] != '{') { SkipJsonValue(json, ref index); continue; }
            index++;
            string name = null;
            while (index < json.Length)
            {
                SkipWhitespace(json, ref index);
                if (index >= json.Length) break;
                if (json[index] == '}') { index++; break; }
                if (json[index] == ',') { index++; continue; }
                if (json[index] != '"') break;
                string field = ReadJsonString(json, ref index);
                if (field == null) break;
                SkipWhitespace(json, ref index);
                if (index >= json.Length || json[index] != ':') break;
                index++;
                SkipWhitespace(json, ref index);
                if (field == "name" && index < json.Length && json[index] == '"') name = ReadJsonString(json, ref index);
                else SkipJsonValue(json, ref index);
            }
            if (!string.IsNullOrEmpty(name)) worldMatcher.Add(name);
        }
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

// OCR under a Cyrillic/Greek recognizer turns Latin letters into look-alike letters
// ("Glacierfall Passage" -> "Glacierfаll Passagе" with Cyrillic а/е). Map them back to
// Latin before matching so zone names resolve to the canonical world-zones.json entry.
internal static class OcrTextMap
{
    public static bool TryMap(char c, out char mapped)
    {
        if (c >= 'A' && c <= 'Z') { mapped = (char)(c + 32); return true; }
        if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) { mapped = c; return true; }
        mapped = c;
        switch (c)
        {
            // Cyrillic look-alikes (lower + upper).
            case '\u0430': case '\u0410': mapped = 'a'; return true; // а А
            case '\u0432': case '\u0412': case '\u044c': case '\u042c': mapped = 'b'; return true; // в В ь Ь
            case '\u0435': case '\u0415': case '\u0451': case '\u0401': mapped = 'e'; return true; // е Е ё Ё
            case '\u043a': case '\u041a': mapped = 'k'; return true; // к К
            case '\u043c': case '\u041c': mapped = 'm'; return true; // м М
            case '\u043d': case '\u041d': mapped = 'h'; return true; // н Н
            case '\u043e': case '\u041e': mapped = 'o'; return true; // о О
            case '\u0440': case '\u0420': mapped = 'p'; return true; // р Р
            case '\u0441': case '\u0421': mapped = 'c'; return true; // с С
            case '\u0442': case '\u0422': mapped = 't'; return true; // т Т
            case '\u0443': case '\u0423': mapped = 'y'; return true; // у У
            case '\u0445': case '\u0425': mapped = 'x'; return true; // х Х
            case '\u0456': case '\u0406': case '\u0457': case '\u0407': mapped = 'i'; return true; // і І ї Ї
            case '\u0458': case '\u0408': mapped = 'j'; return true; // ј Ј
            case '\u0455': case '\u0405': mapped = 's'; return true; // ѕ Ѕ
            case '\u0501': case '\u0500': mapped = 'd'; return true; // ԁ Ԁ
            // Latin/IPA look-alikes.
            case '\u0261': mapped = 'g'; return true; // ɡ
            case '\u0269': case '\u0131': case '\u026a': mapped = 'i'; return true; // ɩ ı ɪ
            case '\u029f': mapped = 'l'; return true; // ʟ
            // Greek look-alikes.
            case '\u03b1': case '\u0391': mapped = 'a'; return true; // α Α
            case '\u03b2': case '\u0392': mapped = 'b'; return true; // β Β
            case '\u03b5': case '\u0395': mapped = 'e'; return true; // ε Ε
            case '\u03b9': case '\u0399': mapped = 'i'; return true; // ι Ι
            case '\u03ba': case '\u039a': mapped = 'k'; return true; // κ Κ
            case '\u03bc': case '\u039c': mapped = 'm'; return true; // μ Μ
            case '\u03bf': case '\u039f': mapped = 'o'; return true; // ο Ο
            case '\u03c1': case '\u03a1': mapped = 'p'; return true; // ρ Ρ
            case '\u03c4': case '\u03a4': mapped = 't'; return true; // τ Τ
            case '\u03c7': case '\u03a7': mapped = 'x'; return true; // χ Χ
        }
        return false;
    }

    public static string Normalize(string value)
    {
        if (string.IsNullOrEmpty(value)) return "";
        var builder = new StringBuilder(value.Length);
        for (int i = 0; i < value.Length; i++)
        {
            char mapped;
            if (TryMap(value[i], out mapped)) builder.Append(mapped);
        }
        return builder.ToString();
    }
}

internal sealed class ZoneMatcher
{
    private const int MinCandidateLength = 10;
    private const int MaxCandidateLength = 16;
    private const int WideMinLength = 10;
    private const int WideMaxDistance = 12;
    private const int WideMinGap = 4;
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
        int distance;
        return MatchLine(line, out distance);
    }

    // Same as MatchLine, but also reports the weighted edit distance of the winning reading (0 for an
    // exact zone name) so the detector can prefer a cleaner pass reading of the same tooltip line.
    public string MatchLine(List<string> line, out int distance)
    {
        distance = int.MaxValue;
        if (line == null || line.Count == 0 || zoneList.Count == 0) return null;
        return Match(new List<List<string>> { line }, out distance);
    }

    public string Match(List<List<string>> lines)
    {
        int distance;
        return Match(lines, out distance);
    }

    public string Match(List<List<string>> lines, out int bestDistance)
    {
        bestDistance = int.MaxValue;
        if (lines == null || lines.Count == 0 || zoneList.Count == 0) return null;
        string exact = null;
        int exactLength = 0;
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
                        // Prefer the longest exact span so "Fort Sterling Portal" is not shortened to
                        // "Fort Sterling" (and wrapped/long names win over their prefixes).
                        if (exact == null || normalized.Length > exactLength)
                        {
                            exact = hit;
                            exactLength = normalized.Length;
                        }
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
        if (exact != null)
        {
            bestDistance = 0;
            return exact;
        }
        if (fuzzyZone != null) bestDistance = fuzzyDistance;
        return fuzzyZone;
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

    public string FindWideInLine(List<string> line, out int bestDistance)
    {
        bestDistance = int.MaxValue;
        if (line == null || line.Count == 0 || zoneList.Count == 0) return null;
        string bestZone = null;
        int best = int.MaxValue;
        bool ambiguous = false;
        for (int i = 0; i < line.Count; i++)
        {
            var raw = new StringBuilder();
            for (int span = 1; span <= 4 && i + span <= line.Count; span++)
            {
                if (raw.Length > 0) raw.Append(' ');
                raw.Append(line[i + span - 1]);
                string text = TrimEdges(raw.ToString());
                if (text.Length < 8 || text.Length > 48) continue;
                string normalized = Normalize(text);
                if (normalized.Length < WideMinLength || normalized.Length > 30) continue;
                if (!LooksLikeWideName(text, normalized)) continue;
                int distance;
                string zone = FindWideClosest(normalized, out distance);
                if (zone == null) continue;
                if (distance < best)
                {
                    best = distance;
                    bestZone = zone;
                    ambiguous = false;
                }
                else if (distance == best && zone != bestZone)
                {
                    ambiguous = true;
                }
            }
        }
        if (bestZone == null || ambiguous) return null;
        bestDistance = best;
        return bestZone;
    }

    private string FindWideClosest(string candidate, out int bestDistance)
    {
        bestDistance = int.MaxValue;
        if (candidate.Length < WideMinLength) return null;
        int searchLimit = WideMaxDistance + WideMinGap;
        string best = null;
        int distance = int.MaxValue;
        int runnerUp = int.MaxValue;
        for (int i = 0; i < zoneList.Count; i++)
        {
            string key = zoneList[i].Key;
            if (key.Length < WideMinLength) continue;
            if (Math.Abs(key.Length - candidate.Length) * 2 > searchLimit) continue;
            int d = EditDistance(candidate, key, searchLimit);
            if (d < 0) continue;
            if (d < distance)
            {
                runnerUp = distance;
                distance = d;
                best = zoneList[i].Value;
            }
            else if (d < runnerUp)
            {
                runnerUp = d;
            }
        }
        if (best == null || distance > WideMaxDistance) return null;
        if (runnerUp - distance < WideMinGap) return null;
        bestDistance = distance;
        return best;
    }

    private static bool LooksLikeWideName(string text, string normalized)
    {
        if (text.Length < 8 || text.Length > 48) return false;
        int letters = 0, digits = 0, junk = 0, words = 1;
        bool previousSpace = false;
        for (int i = 0; i < text.Length; i++)
        {
            char c = text[i];
            char mapped;
            if (OcrTextMap.TryMap(c, out mapped))
            {
                if (mapped >= '0' && mapped <= '9') digits++; else letters++;
                previousSpace = false;
                continue;
            }
            if (c == ' ' || c == '\t' || c == '\u00a0')
            {
                if (!previousSpace && i > 0) words++;
                previousSpace = true;
                continue;
            }
            if (c == '-' || c == '\'' || c == '\u2019' || c == '\u2010' || c == '\u2011' || c == '.') { previousSpace = false; continue; }
            junk++;
        }
        if (letters < WideMinLength || digits > 2 || junk > 2) return false;
        if (words > 5) return false;
        return letters + digits == normalized.Length;
    }

    private static bool PlausibleName(string text, string normalized)
    {
        if (text.Length < 9 || text.Length > 22) return false;
        int letters = 0, digits = 0, separators = 0, junk = 0, run = 0;
        for (int i = 0; i < text.Length; i++)
        {
            char c = text[i];
            char mapped;
            if (OcrTextMap.TryMap(c, out mapped))
            {
                if (mapped >= '0' && mapped <= '9') digits++; else letters++;
                run++;
            }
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
        return OcrTextMap.Normalize(value);
    }
}

internal sealed class WorldZoneMatcher
{
    // Ordinary world zones (world-zones.json): 6..24 characters, spaces and apostrophes.
    // Short names must match exactly; long names allow a small edit distance with a unique best match.
    private const int MinNormalizedLength = 5;
    private const int MaxNormalizedLength = 30;
    // Wide fuzzy fallback (portal destinations under an explicit portal header only).
    private const int WideMinLength = 10;
    private const int WideMaxDistance = 12;
    private const int WideMinGap = 4;
    private readonly Dictionary<string, string> exactZones = new Dictionary<string, string>();
    private readonly List<KeyValuePair<string, string>> zoneList = new List<KeyValuePair<string, string>>();

    public int Count { get { return exactZones.Count; } }

    public void Add(string name)
    {
        if (string.IsNullOrEmpty(name)) return;
        string normalized = Normalize(name);
        if (normalized.Length < MinNormalizedLength || normalized.Length > MaxNormalizedLength) return;
        if (exactZones.ContainsKey(normalized)) return;
        exactZones[normalized] = name;
        zoneList.Add(new KeyValuePair<string, string>(normalized, name));
    }

    // Whole line equals a known world zone name (ignoring case and punctuation).
    public string MatchWholeLine(List<string> line, out bool fuzzy)
    {
        fuzzy = false;
        if (line == null || line.Count == 0 || zoneList.Count == 0) return null;
        var builder = new StringBuilder();
        for (int i = 0; i < line.Count; i++)
        {
            if (string.IsNullOrEmpty(line[i])) continue;
            if (builder.Length > 0) builder.Append(' ');
            builder.Append(line[i]);
        }
        string text = TrimEdges(builder.ToString());
        if (text.Length == 0) return null;
        string normalized = Normalize(text);
        if (normalized.Length < MinNormalizedLength || normalized.Length > MaxNormalizedLength) return null;
        string exact;
        if (exactZones.TryGetValue(normalized, out exact)) return exact;
        if (!LooksLikeName(text, normalized)) return null;
        int distance;
        string zone = FindClosest(normalized, out distance);
        if (zone != null) fuzzy = true;
        return zone;
    }

    // A world zone name appears somewhere inside the line (exact wins over fuzzy).
    public string FindInLine(List<string> line, out bool fuzzy)
    {
        fuzzy = false;
        if (line == null || line.Count == 0 || zoneList.Count == 0) return null;
        string exactHit = null;
        int exactLength = 0;
        string fuzzyHit = null;
        int fuzzyDistance = int.MaxValue;
        for (int i = 0; i < line.Count; i++)
        {
            var raw = new StringBuilder();
            for (int span = 1; span <= 4 && i + span <= line.Count; span++)
            {
                if (raw.Length > 0) raw.Append(' ');
                raw.Append(line[i + span - 1]);
                string text = TrimEdges(raw.ToString());
                if (text.Length == 0) continue;
                string normalized = Normalize(text);
                if (normalized.Length < MinNormalizedLength || normalized.Length > MaxNormalizedLength) continue;
                string exact;
                if (exactZones.TryGetValue(normalized, out exact))
                {
                    // Keep the longest exact span: "Fort Sterling Portal" must not collapse to the
                    // shorter exact prefix "Fort Sterling".
                    if (exactHit == null || normalized.Length > exactLength)
                    {
                        exactHit = exact;
                        exactLength = normalized.Length;
                    }
                    continue;
                }
                if (exactHit != null || !LooksLikeName(text, normalized)) continue;
                int distance;
                string zone = FindClosest(normalized, out distance);
                if (zone != null && distance < fuzzyDistance)
                {
                    fuzzyDistance = distance;
                    fuzzyHit = zone;
                }
            }
        }
        if (exactHit != null) return exactHit;
        if (fuzzyHit != null) fuzzy = true;
        return fuzzyHit;
    }

    public bool ContainsExact(List<string> line)
    {
        if (line == null || line.Count == 0 || zoneList.Count == 0) return false;
        for (int i = 0; i < line.Count; i++)
        {
            var raw = new StringBuilder();
            for (int span = 1; span <= 4 && i + span <= line.Count; span++)
            {
                if (raw.Length > 0) raw.Append(' ');
                raw.Append(line[i + span - 1]);
                string normalized = Normalize(TrimEdges(raw.ToString()));
                if (normalized.Length < MinNormalizedLength || normalized.Length > MaxNormalizedLength) continue;
                if (exactZones.ContainsKey(normalized)) return true;
            }
        }
        return false;
    }

    private static int FuzzyLimit(int length)
    {
        if (length <= 5) return 0;
        // Short zone names (6..9 chars, e.g. "Aspenwood", "Lymhurst") still get one confusable-glyph
        // substitution or one plain substitution; the unique-best gap below (runner-up >= distance+2)
        // keeps random 6..9 char words from matching.
        if (length <= 9) return 2;
        if (length <= 14) return 2;
        if (length <= 19) return 4;
        return 6;
    }

    private string FindClosest(string candidate, out int bestDistance)
    {
        bestDistance = int.MaxValue;
        int limit = FuzzyLimit(candidate.Length);
        if (limit <= 0) return null;
        string best = null;
        int distance = int.MaxValue;
        int runnerUp = int.MaxValue;
        for (int i = 0; i < zoneList.Count; i++)
        {
            string key = zoneList[i].Key;
            if (Math.Abs(key.Length - candidate.Length) * 2 > limit) continue;
            int d = EditDistance(candidate, key, limit);
            if (d < 0) continue;
            if (d < distance)
            {
                runnerUp = distance;
                distance = d;
                best = zoneList[i].Value;
            }
            else if (d < runnerUp) runnerUp = d;
        }
        if (best == null) return null;
        if (distance >= runnerUp) return null;
        if (distance > 0 && runnerUp - distance < 2) return null;
        bestDistance = distance;
        return best;
    }

    private static bool LooksLikeName(string text, string normalized)
    {
        if (text.Length < 6 || text.Length > 40) return false;
        int letters = 0, digits = 0, junk = 0, words = 1;
        bool previousSpace = false;
        for (int i = 0; i < text.Length; i++)
        {
            char c = text[i];
            char mapped;
            if (OcrTextMap.TryMap(c, out mapped))
            {
                if (mapped >= '0' && mapped <= '9') digits++; else letters++;
                previousSpace = false;
                continue;
            }
            if (c == ' ' || c == '\t' || c == '\u00a0')
            {
                if (!previousSpace && i > 0) words++;
                previousSpace = true;
                continue;
            }
            if (c == '-' || c == '\'' || c == '\u2019' || c == '\u2010' || c == '\u2011' || c == '.') { previousSpace = false; continue; }
            junk++;
        }
        if (letters < 6 || digits > 2 || junk > 3) return false;
        if (words > 5) return false;
        return letters + digits == normalized.Length;
    }

    // Wider fuzzy match for portal destinations: heavier OCR corruption than FindInLine allows, but only
    // when one candidate is clearly closer than every other zone (unique best match).
    public string FindWideInLine(List<string> line, out int bestDistance)
    {
        bestDistance = int.MaxValue;
        if (line == null || line.Count == 0 || zoneList.Count == 0) return null;
        string bestZone = null;
        int best = int.MaxValue;
        bool ambiguous = false;
        for (int i = 0; i < line.Count; i++)
        {
            var raw = new StringBuilder();
            for (int span = 1; span <= 4 && i + span <= line.Count; span++)
            {
                if (raw.Length > 0) raw.Append(' ');
                raw.Append(line[i + span - 1]);
                string text = TrimEdges(raw.ToString());
                if (text.Length < 8 || text.Length > 48) continue;
                string normalized = Normalize(text);
                if (normalized.Length < WideMinLength || normalized.Length > MaxNormalizedLength) continue;
                if (!LooksLikeWideName(text, normalized)) continue;
                int distance;
                string zone = FindWideClosest(normalized, out distance);
                if (zone == null) continue;
                if (distance < best)
                {
                    best = distance;
                    bestZone = zone;
                    ambiguous = false;
                }
                else if (distance == best && zone != bestZone)
                {
                    ambiguous = true;
                }
            }
        }
        if (bestZone == null || ambiguous) return null;
        bestDistance = best;
        return bestZone;
    }

    private string FindWideClosest(string candidate, out int bestDistance)
    {
        bestDistance = int.MaxValue;
        if (candidate.Length < WideMinLength) return null;
        int searchLimit = WideMaxDistance + WideMinGap;
        string best = null;
        int distance = int.MaxValue;
        int runnerUp = int.MaxValue;
        for (int i = 0; i < zoneList.Count; i++)
        {
            string key = zoneList[i].Key;
            if (key.Length < WideMinLength) continue;
            if (Math.Abs(key.Length - candidate.Length) * 2 > searchLimit) continue;
            int d = EditDistance(candidate, key, searchLimit);
            if (d < 0) continue;
            if (d < distance)
            {
                runnerUp = distance;
                distance = d;
                best = zoneList[i].Value;
            }
            else if (d < runnerUp)
            {
                runnerUp = d;
            }
        }
        if (best == null || distance > WideMaxDistance) return null;
        if (runnerUp - distance < WideMinGap) return null;
        bestDistance = distance;
        return best;
    }

    private static bool LooksLikeWideName(string text, string normalized)
    {
        if (text.Length < 8 || text.Length > 48) return false;
        int letters = 0, digits = 0, junk = 0, words = 1;
        bool previousSpace = false;
        for (int i = 0; i < text.Length; i++)
        {
            char c = text[i];
            char mapped;
            if (OcrTextMap.TryMap(c, out mapped))
            {
                if (mapped >= '0' && mapped <= '9') digits++; else letters++;
                previousSpace = false;
                continue;
            }
            if (c == ' ' || c == '\t' || c == '\u00a0')
            {
                if (!previousSpace && i > 0) words++;
                previousSpace = true;
                continue;
            }
            if (c == '-' || c == '\'' || c == '\u2019' || c == '\u2010' || c == '\u2011' || c == '.') { previousSpace = false; continue; }
            junk++;
        }
        if (letters < WideMinLength || digits > 2 || junk > 2) return false;
        if (words > 5) return false;
        return letters + digits == normalized.Length;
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

    public static string NormalizeText(string value)
    {
        return OcrTextMap.Normalize(value);
    }

    private static string Normalize(string value)
    {
        return OcrTextMap.Normalize(value);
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
    private readonly Dictionary<string, OverlayWindow> overlays = new Dictionary<string, OverlayWindow>();
    private readonly Dictionary<string, string> pendingOverlaySignals = new Dictionary<string, string>();
    private BuffAlertWindow buffAlert;
    private DiscordGateWindow discordGate;
    private readonly MacroEngine macroEngine = new MacroEngine(AtlasWindow.Port);
    private bool pendingDiscordGate;
    private PortalDetector detector;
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
        foreach (KeyValuePair<string, OverlayWindow> pair in new List<KeyValuePair<string, OverlayWindow>>(overlays))
        {
            OverlayWindow activeOverlay = pair.Value;
            if (activeOverlay != null && !activeOverlay.IsDisposed) activeOverlay.OnAppActivated();
        }
        DiscordGateWindow activeGate = discordGate;
        if (activeGate != null && !activeGate.IsDisposed) activeGate.OnAppActivated();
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
        foreach (KeyValuePair<string, OverlayWindow> pair in new List<KeyValuePair<string, OverlayWindow>>(overlays))
        {
            OverlayWindow window = pair.Value;
            if (window == null) continue;
            try { if (!window.IsDisposed) window.Close(); } catch { }
        }
        overlays.Clear();
        pendingOverlaySignals.Clear();
        if (buffAlert != null) { try { buffAlert.Close(); } catch { } buffAlert = null; }
        if (discordGate != null) { try { discordGate.CloseForExit(); } catch { } discordGate = null; }
        try { macroEngine.Dispose(); } catch { }
        pendingDiscordGate = false;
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
        string macros = null;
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
            if (key == "macros") macros = value;
            int parsed;
            if (key == "width" && int.TryParse(value, out parsed)) width = parsed;
            if (key == "height" && int.TryParse(value, out parsed)) height = parsed;
        }
        if (!string.IsNullOrEmpty(macros) && macros.Length <= 1000000) ApplyMacrosSignal(macros);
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

    private void ApplyMacrosSignal(string value)
    {
        try
        {
            string json = Encoding.UTF8.GetString(Convert.FromBase64String(value));
            var serializer = new JavaScriptSerializer();
            serializer.MaxJsonLength = 1048576;
            MacroConfigDto parsed = serializer.Deserialize<MacroConfigDto>(json);
            macroEngine.Apply(parsed);
            MacroClickerDto clicker = parsed != null ? parsed.clicker : null;
            bool clickerEnabled = clicker != null && clicker.enabled;
            int clickerClicks = clicker != null && clicker.clicks != null ? clicker.clicks.Count : 0;
            string clickerRepeats = clicker != null && clicker.repeats.HasValue ? clicker.repeats.Value.ToString() : "null";
            string recordKey = clicker != null && clicker.recordKey != null ? clicker.recordKey : "";
            string playKey = clicker != null && clicker.playKey != null ? clicker.playKey : "";
            PortalLog.Write("macros applied clickerEnabled=" + clickerEnabled + " clicks=" + clickerClicks + " repeats=" + clickerRepeats + " recordKey=" + recordKey + " playKey=" + playKey);
        }
        catch (Exception error)
        {
            PortalLog.Write("macro signal failed: " + error.Message);
        }
    }

    private void HandleMacroCommand(string command)
    {
        if (closing || string.IsNullOrEmpty(command)) return;
        command = command.Trim();
        if (command == "start-record") macroEngine.RequestStartRecord();
        else if (command == "stop-record") macroEngine.RequestStopRecord();
        else if (command == "play") macroEngine.RequestPlay();
        else if (command == "stop") macroEngine.RequestStopPlayback();
        else PortalLog.Write("macro command ignored: " + command);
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
                    Rectangle? union = null;
                    foreach (KeyValuePair<string, OverlayWindow> pair in overlays)
                    {
                        OverlayWindow current = pair.Value;
                        if (current == null || current.IsDisposed || !current.IsActive) continue;
                        Rectangle bounds = current.BoundsSnapshot;
                        if (bounds.Width <= 0 || bounds.Height <= 0) continue;
                        union = union.HasValue ? Rectangle.Union(union.Value, bounds) : bounds;
                    }
                    return union;
                },
                Path.Combine(baseDir, "app", "overlay-ocr.ps1"),
                Path.Combine(baseDir, "app", "data", "zones.json"),
                Path.Combine(baseDir, "app", "data", "world-zones.json"),
                Port);
            if (pendingOverlaySignals.Count > 0)
            {
                List<string> pending = new List<string>(pendingOverlaySignals.Values);
                pendingOverlaySignals.Clear();
                foreach (string pendingSignal in pending) ShowOverlayFromSignal(pendingSignal);
            }
            web.Source = new Uri("http://127.0.0.1:" + Port + "/");
            status.Visible = false;
            web.Visible = true;
            web.BringToFront();
            if (pendingDiscordGate) ShowDiscordGate();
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
            const string gateMarker = "AO-GATE:";
            int gateIndex = e.Data.IndexOf(gateMarker, StringComparison.Ordinal);
            if (gateIndex >= 0)
            {
                string gateSignal = e.Data.Substring(gateIndex + gateMarker.Length).Trim();
                try { BeginInvoke(new Action<string>(HandleDiscordGateSignal), gateSignal); } catch { }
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
            const string macroMarker = "AO-MACRO:";
            int macroIndex = e.Data.IndexOf(macroMarker, StringComparison.Ordinal);
            if (macroIndex >= 0)
            {
                string macroCommand = e.Data.Substring(macroIndex + macroMarker.Length).Trim();
                try { BeginInvoke(new Action<string>(HandleMacroCommand), macroCommand); } catch { }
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

    private static string NormalizeOverlayWindowId(string id)
    {
        if (string.IsNullOrEmpty(id) || id.Length > 24) return "";
        for (int i = 0; i < id.Length; i++)
        {
            char c = id[i];
            bool ok = (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_' || c == '-';
            if (!ok) return "";
        }
        return id;
    }

    private static string OverlayWindowIdFromSignal(string signal)
    {
        if (string.IsNullOrEmpty(signal) || !signal.StartsWith("show:", StringComparison.Ordinal)) return "";
        string payload = signal.Substring(5);
        int colon = payload.IndexOf(':');
        string raw = colon >= 0 ? payload.Substring(0, colon) : payload;
        string id = NormalizeOverlayWindowId(raw);
        return id.Length > 0 ? id : "main";
    }

    internal void ForgetOverlay(string id, OverlayWindow window)
    {
        if (string.IsNullOrEmpty(id) || window == null) return;
        OverlayWindow current;
        if (overlays.TryGetValue(id, out current) && ReferenceEquals(current, window)) overlays.Remove(id);
    }

    private void HandleOverlaySignal(string signal)
    {
        if (closing || string.IsNullOrEmpty(signal)) return;
        signal = signal.Trim();
        if (signal == "hide")
        {
            pendingOverlaySignals.Clear();
            foreach (KeyValuePair<string, OverlayWindow> pair in new List<KeyValuePair<string, OverlayWindow>>(overlays))
            {
                OverlayWindow window = pair.Value;
                if (window == null) continue;
                try { if (!window.IsDisposed) window.HideOverlay(); } catch { }
            }
            return;
        }
        if (signal.StartsWith("close:", StringComparison.Ordinal))
        {
            string closeId = NormalizeOverlayWindowId(signal.Substring(6).Trim());
            if (closeId.Length == 0) return;
            pendingOverlaySignals.Remove(closeId);
            OverlayWindow existing;
            if (overlays.TryGetValue(closeId, out existing))
            {
                overlays.Remove(closeId);
                if (existing != null)
                {
                    try { if (!existing.IsDisposed) existing.HideOverlay(); } catch { }
                    try { if (!existing.IsDisposed) existing.Close(); } catch { }
                    try { if (!existing.IsDisposed) existing.Dispose(); } catch { }
                }
            }
            return;
        }
        if (!signal.StartsWith("show:", StringComparison.Ordinal)) return;
        if (environment == null)
        {
            string pendingId = OverlayWindowIdFromSignal(signal);
            if (pendingId.Length > 0) pendingOverlaySignals[pendingId] = signal;
            return;
        }
        ShowOverlayFromSignal(signal);
    }

    private void ShowOverlayFromSignal(string signal)
    {
        if (closing || string.IsNullOrEmpty(signal) || !signal.StartsWith("show:", StringComparison.Ordinal)) return;
        string payload = signal.Substring(5).Trim();
        string[] parts = payload.Split(':');
        if (parts.Length < 2) return;
        string windowId = NormalizeOverlayWindowId(parts[0]);
        if (windowId.Length == 0) windowId = "main";
        string corner = parts[1].Length > 0 ? parts[1] : "tr";
        int x = 0, y = 0;
        bool hasPos = parts.Length >= 4 && int.TryParse(parts[2], out x) && int.TryParse(parts[3], out y);
        bool move = false, hidden = false;
        double scaleX = 1.0, scaleY = 1.0;
        double opacity = 0.85;
        for (int i = 4; i < parts.Length; i++)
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
        ShowOverlay(windowId, corner, hasPos ? x : (int?)null, hasPos ? y : (int?)null, move, hidden, scaleX, scaleY, opacity);
    }

    private void ShowOverlay(string windowId, string corner, int? x, int? y, bool move, bool hidden, double scaleX, double scaleY, double opacity)
    {
        if (closing || environment == null) return;
        string id = NormalizeOverlayWindowId(windowId);
        if (id.Length == 0) id = "main";
        OverlayWindow window;
        if (!overlays.TryGetValue(id, out window) || window == null || window.IsDisposed)
        {
            window = new OverlayWindow(environment, this, id);
            overlays[id] = window;
        }
        window.ShowCorner(corner, x, y, move, hidden, scaleX, scaleY, opacity);
    }

    private void HandleDiscordGateSignal(string signal)
    {
        if (closing || string.IsNullOrEmpty(signal)) return;
        if (signal == "hide")
        {
            pendingDiscordGate = false;
            if (discordGate != null) discordGate.HideGate();
            return;
        }
        if (signal != "show") return;
        pendingDiscordGate = true;
        if (environment != null) ShowDiscordGate();
    }

    private void ShowDiscordGate()
    {
        if (closing || environment == null || !pendingDiscordGate) return;
        pendingDiscordGate = false;
        if (discordGate == null || discordGate.IsDisposed)
            discordGate = new DiscordGateWindow(environment, this, OpenExternal);
        discordGate.ShowGate();
    }

    internal static void OpenExternal(string uri)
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
    private readonly string windowId;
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
    private const double HiddenOpacityLevel = 0.0;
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

    public OverlayWindow(CoreWebView2Environment environment, Form appOwner, string windowId)
    {
        this.environment = environment;
        this.appOwner = appOwner;
        this.windowId = string.IsNullOrEmpty(windowId) ? "main" : windowId;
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
            hoverHot = !moveMode && !hidden && CursorOverToggle();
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
        double next = hidden && !moveMode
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
        AtlasWindow owner = appOwner as AtlasWindow;
        if (owner != null)
        {
            try { owner.ForgetOverlay(windowId, this); } catch { }
        }
        base.OnFormClosed(e);
    }

    private static string JsonEscape(string value)
    {
        if (string.IsNullOrEmpty(value)) return "";
        return value.Replace("\\", "\\\\").Replace("\"", "\\\"");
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
            core.Navigate("http://127.0.0.1:4179/overlay?window=" + Uri.EscapeDataString(windowId));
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
        if (!active || moveMode || hidden || IsDisposed || !Visible) return;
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
        string body = "{\"windowId\":\"" + JsonEscape(windowId) + "\",\"scaleX\":" + sx.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture)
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
        string body = "{\"windowId\":\"" + JsonEscape(windowId) + "\",\"x\":" + x + ",\"y\":" + y + "}";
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

internal sealed class DiscordGateWindow : Form
{
    private readonly CoreWebView2Environment environment;
    private readonly Form appOwner;
    private readonly Action<string> openExternal;
    private readonly WebView2 web;
    private readonly System.Windows.Forms.Timer foregroundTimer = new System.Windows.Forms.Timer();
    private bool initialized;
    private bool allowClose;
    private OverlayForeground.Target foregroundTarget = OverlayForeground.Target.None;
    private const int GateWidth = 620;
    private const int GateHeight = 400;
    private const uint SwpNoSize = 0x0001;
    private const uint SwpNoMove = 0x0002;
    private const uint SwpNoActivate = 0x0010;

    protected override bool ShowWithoutActivation { get { return true; } }

    protected override CreateParams CreateParams
    {
        get
        {
            CreateParams cp = base.CreateParams;
            cp.ExStyle |= 0x00000080;
            return cp;
        }
    }

    public DiscordGateWindow(CoreWebView2Environment environment, Form appOwner, Action<string> openExternal)
    {
        this.environment = environment;
        this.appOwner = appOwner;
        this.openExternal = openExternal;
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        ClientSize = new Size(GateWidth, GateHeight);
        BackColor = Color.FromArgb(11, 15, 22);
        web = new WebView2 { Dock = DockStyle.Fill };
        web.DefaultBackgroundColor = Color.FromArgb(11, 15, 22);
        Controls.Add(web);
        foregroundTimer.Interval = 200;
        foregroundTimer.Tick += delegate { UpdateForegroundLayer(false); };
    }

    public void ShowGate()
    {
        if (IsDisposed) return;
        PlaceCentered();
        if (!Visible)
        {
            UpdateForegroundLayer(true);
            Show();
        }
        UpdateForegroundLayer(true);
        if (!foregroundTimer.Enabled) foregroundTimer.Start();
        if (!initialized)
        {
            initialized = true;
            BeginInit();
        }
        try
        {
            CoreWebView2 core = web.CoreWebView2;
            if (core != null) core.PostWebMessageAsString("show");
        }
        catch { }
    }

    public void HideGate()
    {
        foregroundTimer.Stop();
        if (!IsDisposed && Visible) Hide();
    }

    public void OnAppActivated()
    {
        if (IsDisposed || !Visible) return;
        UpdateForegroundLayer(true);
    }

    public void CloseForExit()
    {
        allowClose = true;
        try { Close(); } catch { }
    }

    private void PlaceCentered()
    {
        float scale = 1f;
        try
        {
            using (Graphics graphics = Graphics.FromHwnd(IntPtr.Zero))
            {
                if (graphics.DpiX > 0f) scale = graphics.DpiX / 96f;
            }
        }
        catch { scale = 1f; }
        Screen screen = Screen.PrimaryScreen;
        try
        {
            IntPtr foreground = NativeInput.GetForegroundWindow();
            if (foreground != IntPtr.Zero && !(IsHandleCreated && foreground == Handle)) screen = Screen.FromHandle(foreground);
        }
        catch { }
        Rectangle area = screen.WorkingArea;
        int width = Math.Max(320, (int)Math.Round(GateWidth * scale));
        int height = Math.Max(220, (int)Math.Round(GateHeight * scale));
        if (width > area.Width) width = area.Width;
        if (height > area.Height) height = area.Height;
        int x = area.Left + Math.Max(0, (area.Width - width) / 2);
        int y = area.Top + Math.Max(0, (area.Height - height) / 2);
        Bounds = new Rectangle(x, y, width, height);
    }

    private void UpdateForegroundLayer(bool force)
    {
        if (IsDisposed) return;
        IntPtr foreground = NativeInput.GetForegroundWindow();
        if (IsHandleCreated && foreground == Handle) return;
        OverlayForeground.Target target = OverlayForeground.Current(false);
        if (!force && target == foregroundTarget) return;
        foregroundTarget = target;
        bool overApp = target == OverlayForeground.Target.App;
        OverlayForeground.ApplyLayer(this, appOwner, overApp);
    }

    private void DismissFromHost()
    {
        HideGate();
        Task.Run(delegate
        {
            try
            {
                var request = System.Net.WebRequest.Create("http://127.0.0.1:" + AtlasWindow.Port + "/api/discord/gate/dismiss");
                request.Method = "POST";
                request.ContentType = "application/json";
                request.Timeout = 2000;
                byte[] data = Encoding.UTF8.GetBytes("{}");
                request.ContentLength = data.Length;
                using (Stream stream = request.GetRequestStream()) stream.Write(data, 0, data.Length);
                using (var response = request.GetResponse()) { }
            }
            catch { }
        });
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
            core.WebMessageReceived += OnMessage;
            core.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs args)
            {
                args.Handled = true;
                if (openExternal != null) openExternal(args.Uri);
            };
            core.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs args)
            {
                string uri = args.Uri ?? "";
                if (uri.StartsWith("http://127.0.0.1:", StringComparison.OrdinalIgnoreCase) || uri.StartsWith("https://127.0.0.1:", StringComparison.OrdinalIgnoreCase)) return;
                if (uri.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                {
                    args.Cancel = true;
                    if (openExternal != null) openExternal(uri);
                }
            };
            core.NavigationCompleted += delegate(object sender, CoreWebView2NavigationCompletedEventArgs args)
            {
                if (!args.IsSuccess)
                {
                    PortalLog.Write("discord gate navigation failed " + args.WebErrorStatus);
                    return;
                }
                try { core.PostWebMessageAsString("show"); } catch { }
            };
            core.ProcessFailed += delegate(object sender, CoreWebView2ProcessFailedEventArgs args)
            {
                PortalLog.Write("discord gate process failed " + args.ProcessFailedKind);
                if (IsDisposed) return;
                try { BeginInvoke((Action)delegate { if (!IsDisposed) core.Reload(); }); } catch { }
            };
            core.Navigate("http://127.0.0.1:" + AtlasWindow.Port + "/discord-gate");
        }
        catch (Exception error)
        {
            PortalLog.Write("discord gate init failed " + error.Message);
            initialized = false;
            if (IsDisposed || !Visible) return;
            System.Windows.Forms.Timer retry = new System.Windows.Forms.Timer();
            retry.Interval = 1500;
            retry.Tick += delegate
            {
                retry.Stop();
                retry.Dispose();
                if (IsDisposed || !Visible || initialized) return;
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
        if (text == "hide") HideGate();
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (!allowClose && e.CloseReason == CloseReason.UserClosing)
        {
            e.Cancel = true;
            DismissFromHost();
            return;
        }
        foregroundTimer.Stop();
        base.OnFormClosing(e);
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        foregroundTimer.Stop();
        base.OnFormClosed(e);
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
