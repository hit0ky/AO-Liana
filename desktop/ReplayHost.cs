using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Globalization;
using System.IO;
using System.Media;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

// AO Liana replay buffer host.
// Protocol: one JSON object per line on stdin/stdout (stdout is protocol only, logs go to stderr).
// Request:  {"id":1,"method":"...","params":{...}}
// Response: {"id":1,"ok":true,"result":{...}} / {"id":1,"ok":false,"error":"..."}
// Events:   {"event":"saved","clip":{...}}
class Program
{
    static int Main(string[] args)
    {
        try
        {
            WindowFinder.EnableDpiAwareness();
            ReplayEngine engine = new ReplayEngine();
            return engine.RunProtocolLoop();
        }
        catch (Exception ex)
        {
            Log.Write("fatal: " + ex);
            return 1;
        }
    }
}

static class Log
{
    static readonly object Sync = new object();
    public static void Write(string message)
    {
        try
        {
            lock (Sync) { Console.Error.WriteLine("[replay-host] " + message); Console.Error.Flush(); }
        }
        catch { }
    }
}

static class Protocol
{
    static readonly object WriteLock = new object();
    static readonly Stream Out = Console.OpenStandardOutput();

    public static void Send(object payload)
    {
        try
        {
            string line = Json.Stringify(payload);
            byte[] bytes = Encoding.UTF8.GetBytes(line + "\n");
            lock (WriteLock)
            {
                Out.Write(bytes, 0, bytes.Length);
                Out.Flush();
            }
        }
        catch (Exception ex)
        {
            Log.Write("stdout write failed: " + ex.Message);
        }
    }

    public static void SendOk(long id, object result)
    {
        Dictionary<string, object> msg = new Dictionary<string, object>();
        msg["id"] = id;
        msg["ok"] = true;
        msg["result"] = result ?? new Dictionary<string, object>();
        Send(msg);
    }

    public static void SendError(long id, string error)
    {
        Dictionary<string, object> msg = new Dictionary<string, object>();
        msg["id"] = id;
        msg["ok"] = false;
        msg["error"] = error ?? "unknown error";
        Send(msg);
    }

    public static void SendEvent(string name, object payload)
    {
        Dictionary<string, object> msg = new Dictionary<string, object>();
        msg["event"] = name;
        if (payload != null)
        {
            Dictionary<string, object> asDict = payload as Dictionary<string, object>;
            if (asDict != null)
            {
                foreach (KeyValuePair<string, object> kv in asDict) msg[kv.Key] = kv.Value;
            }
        }
        Send(msg);
    }
}

static class Json
{
    public static object Parse(string text)
    {
        int i = 0;
        object value = ParseValue(text, ref i);
        SkipWs(text, ref i);
        if (i != text.Length) throw new FormatException("trailing characters in json");
        return value;
    }

    static void SkipWs(string s, ref int i)
    {
        while (i < s.Length)
        {
            char c = s[i];
            if (c == ' ' || c == '\t' || c == '\r' || c == '\n') { i++; continue; }
            break;
        }
    }

    static object ParseValue(string s, ref int i)
    {
        SkipWs(s, ref i);
        if (i >= s.Length) throw new FormatException("unexpected end of json");
        char c = s[i];
        if (c == '{')
        {
            i++;
            Dictionary<string, object> dict = new Dictionary<string, object>();
            SkipWs(s, ref i);
            if (i < s.Length && s[i] == '}') { i++; return dict; }
            while (true)
            {
                SkipWs(s, ref i);
                if (i >= s.Length || s[i] != '"') throw new FormatException("expected property name");
                string key = ParseString(s, ref i);
                SkipWs(s, ref i);
                if (i >= s.Length || s[i] != ':') throw new FormatException("expected colon");
                i++;
                object val = ParseValue(s, ref i);
                dict[key] = val;
                SkipWs(s, ref i);
                if (i >= s.Length) throw new FormatException("unterminated object");
                if (s[i] == ',') { i++; continue; }
                if (s[i] == '}') { i++; break; }
                throw new FormatException("expected comma or brace");
            }
            return dict;
        }
        if (c == '[')
        {
            i++;
            List<object> list = new List<object>();
            SkipWs(s, ref i);
            if (i < s.Length && s[i] == ']') { i++; return list; }
            while (true)
            {
                object val = ParseValue(s, ref i);
                list.Add(val);
                SkipWs(s, ref i);
                if (i >= s.Length) throw new FormatException("unterminated array");
                if (s[i] == ',') { i++; continue; }
                if (s[i] == ']') { i++; break; }
                throw new FormatException("expected comma or bracket");
            }
            return list;
        }
        if (c == '"') return ParseString(s, ref i);
        if (MatchWord(s, i, "true")) { i += 4; return true; }
        if (MatchWord(s, i, "false")) { i += 5; return false; }
        if (MatchWord(s, i, "null")) { i += 4; return null; }
        return ParseNumber(s, ref i);
    }

    static bool MatchWord(string s, int i, string word)
    {
        return i + word.Length <= s.Length && string.CompareOrdinal(s, i, word, 0, word.Length) == 0;
    }

    static string ParseString(string s, ref int i)
    {
        i++; // opening quote
        StringBuilder sb = new StringBuilder();
        while (i < s.Length)
        {
            char c = s[i++];
            if (c == '"') return sb.ToString();
            if (c != '\\') { sb.Append(c); continue; }
            if (i >= s.Length) break;
            char e = s[i++];
            switch (e)
            {
                case '"': sb.Append('"'); break;
                case '\\': sb.Append('\\'); break;
                case '/': sb.Append('/'); break;
                case 'b': sb.Append('\b'); break;
                case 'f': sb.Append('\f'); break;
                case 'n': sb.Append('\n'); break;
                case 'r': sb.Append('\r'); break;
                case 't': sb.Append('\t'); break;
                case 'u':
                    if (i + 4 > s.Length) throw new FormatException("bad unicode escape");
                    int code = int.Parse(s.Substring(i, 4), NumberStyles.HexNumber, CultureInfo.InvariantCulture);
                    sb.Append((char)code);
                    i += 4;
                    break;
                default:
                    throw new FormatException("bad escape");
            }
        }
        throw new FormatException("unterminated string");
    }

    static object ParseNumber(string s, ref int i)
    {
        int start = i;
        while (i < s.Length)
        {
            char c = s[i];
            if ((c >= '0' && c <= '9') || c == '-' || c == '+' || c == '.' || c == 'e' || c == 'E') { i++; continue; }
            break;
        }
        if (i == start) throw new FormatException("unexpected token");
        string token = s.Substring(start, i - start);
        bool isInt = token.IndexOf('.') < 0 && token.IndexOf('e') < 0 && token.IndexOf('E') < 0;
        if (isInt)
        {
            long l;
            if (long.TryParse(token, NumberStyles.Integer, CultureInfo.InvariantCulture, out l)) return l;
        }
        double d;
        if (double.TryParse(token, NumberStyles.Float, CultureInfo.InvariantCulture, out d)) return d;
        throw new FormatException("bad number");
    }

    public static string Stringify(object value)
    {
        StringBuilder sb = new StringBuilder();
        WriteValue(sb, value);
        return sb.ToString();
    }

    static void WriteValue(StringBuilder sb, object value)
    {
        if (value == null) { sb.Append("null"); return; }
        string s = value as string;
        if (s != null) { WriteString(sb, s); return; }
        if (value is bool) { sb.Append(((bool)value) ? "true" : "false"); return; }
        IDictionary<string, object> dict = value as IDictionary<string, object>;
        if (dict != null)
        {
            sb.Append('{');
            bool first = true;
            foreach (KeyValuePair<string, object> kv in dict)
            {
                if (!first) sb.Append(',');
                first = false;
                WriteString(sb, kv.Key);
                sb.Append(':');
                WriteValue(sb, kv.Value);
            }
            sb.Append('}');
            return;
        }
        IEnumerable list = value as IEnumerable;
        if (list != null && !(value is string))
        {
            sb.Append('[');
            bool first = true;
            foreach (object item in list)
            {
                if (!first) sb.Append(',');
                first = false;
                WriteValue(sb, item);
            }
            sb.Append(']');
            return;
        }
        if (value is double || value is float)
        {
            double d = Convert.ToDouble(value, CultureInfo.InvariantCulture);
            if (double.IsNaN(d) || double.IsInfinity(d)) { sb.Append("null"); return; }
            sb.Append(d.ToString("R", CultureInfo.InvariantCulture));
            return;
        }
        if (value is int || value is long || value is uint || value is short || value is byte)
        {
            sb.Append(Convert.ToInt64(value, CultureInfo.InvariantCulture).ToString(CultureInfo.InvariantCulture));
            return;
        }
        WriteString(sb, Convert.ToString(value, CultureInfo.InvariantCulture));
    }

    static void WriteString(StringBuilder sb, string s)
    {
        sb.Append('"');
        for (int i = 0; i < s.Length; i++)
        {
            char c = s[i];
            if (c == '"') sb.Append("\\\"");
            else if (c == '\\') sb.Append("\\\\");
            else if (c == '\b') sb.Append("\\b");
            else if (c == '\f') sb.Append("\\f");
            else if (c == '\n') sb.Append("\\n");
            else if (c == '\r') sb.Append("\\r");
            else if (c == '\t') sb.Append("\\t");
            else if (c < ' ') sb.Append("\\u" + ((int)c).ToString("x4", CultureInfo.InvariantCulture));
            else sb.Append(c);
        }
        sb.Append('"');
    }
}

static class Param
{
    public static bool Has(Dictionary<string, object> p, string key)
    {
        return p != null && p.ContainsKey(key) && p[key] != null;
    }

    public static string GetString(Dictionary<string, object> p, string key, string fallback)
    {
        if (p == null || !p.ContainsKey(key) || p[key] == null) return fallback;
        object v = p[key];
        if (v is string) return (string)v;
        return fallback;
    }

    public static bool TryNumber(object v, out double result)
    {
        result = 0;
        if (v == null) return false;
        if (v is long) { result = (long)v; return true; }
        if (v is int) { result = (int)v; return true; }
        if (v is double) { result = (double)v; return !double.IsNaN(result) && !double.IsInfinity(result); }
        if (v is float) { result = (float)v; return true; }
        if (v is decimal) { result = (double)(decimal)v; return true; }
        string s = v as string;
        if (s != null) return double.TryParse(s.Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out result);
        return false;
    }

    public static bool TryGetNumber(Dictionary<string, object> p, string key, out double result)
    {
        result = 0;
        if (p == null || !p.ContainsKey(key) || p[key] == null) return false;
        return TryNumber(p[key], out result);
    }

    public static bool GetBool(Dictionary<string, object> p, string key, bool fallback)
    {
        if (p == null || !p.ContainsKey(key) || p[key] == null) return fallback;
        object v = p[key];
        if (v is bool) return (bool)v;
        return fallback;
    }

    public static long GetLong(Dictionary<string, object> p, string key, long fallback)
    {
        double d;
        if (p != null && TryGetNumber(p, key, out d)) return (long)d;
        return fallback;
    }
}

class HostException : Exception
{
    public HostException(string message) : base(message) { }
}

class ClipMeta
{
    public string Id = "";
    public string FileName = "";
    public long SizeBytes;
    public string CreatedAt = "";
    public long DurationMs;
    public int Width;
    public int Height;
    public int Fps;
    public bool HasAudio;

    public Dictionary<string, object> ToJson()
    {
        Dictionary<string, object> d = new Dictionary<string, object>();
        d["id"] = Id;
        d["fileName"] = FileName;
        d["sizeBytes"] = SizeBytes;
        d["createdAt"] = CreatedAt;
        d["durationMs"] = DurationMs;
        d["width"] = Width;
        d["height"] = Height;
        d["fps"] = Fps;
        d["hasAudio"] = HasAudio;
        return d;
    }
}

class ReplaySettings
{
    public int Fps = 60;
    public int Resolution = 720;
    public int DurationSec = 60;
    public string OutputDir = "";
    public string AudioOutput = "default";
    public string AudioInput = "none";
    public int GameVolume = 100;
    public int MicVolume = 100;
    public string Hotkey = "F10";
    public string CaptureMode = "window";
    public bool RecordWithoutAlbion = false;
    public bool AutoStart = false;

    public ReplaySettings Clone()
    {
        ReplaySettings c = new ReplaySettings();
        c.Fps = Fps;
        c.Resolution = Resolution;
        c.DurationSec = DurationSec;
        c.OutputDir = OutputDir;
        c.AudioOutput = AudioOutput;
        c.AudioInput = AudioInput;
        c.GameVolume = GameVolume;
        c.MicVolume = MicVolume;
        c.Hotkey = Hotkey;
        c.CaptureMode = CaptureMode;
        c.RecordWithoutAlbion = RecordWithoutAlbion;
        c.AutoStart = AutoStart;
        return c;
    }
}

static class FfmpegUtil
{
    public static string ExePath = Locate();
    static string cachedEncoder = "";
    static bool encoderDone = false;
    static readonly object encoderLock = new object();
    static readonly object activeLock = new object();
    static readonly List<Process> activeProcesses = new List<Process>();

    public static readonly string[] EncoderCandidates = new string[] { "h264_amf", "h264_mf", "libopenh264" };

    static string Locate()
    {
        try
        {
            string env = Environment.GetEnvironmentVariable("AO_LIANA_FFMPEG");
            if (!string.IsNullOrEmpty(env) && File.Exists(env)) return env;
            string exeDir = "";
            try { exeDir = Path.GetDirectoryName(Process.GetCurrentProcess().MainModule.FileName); } catch { }
            if (!string.IsNullOrEmpty(exeDir))
            {
                string bundled = Path.Combine(Path.Combine(exeDir, "tools"), "ffmpeg.exe");
                if (File.Exists(bundled)) return bundled;
            }
            string local = Environment.GetEnvironmentVariable("LOCALAPPDATA");
            if (!string.IsNullOrEmpty(local))
            {
                string cache = Path.Combine(Path.Combine(Path.Combine(Path.Combine(local, "AvalonAtlas"), "tools"), "ffmpeg"), "ffmpeg.exe");
                if (File.Exists(cache)) return cache;
            }
            if (!string.IsNullOrEmpty(exeDir))
            {
                string vendor = Path.Combine(Path.Combine(Path.Combine(exeDir, "vendor"), "ffmpeg"), "ffmpeg.exe");
                if (File.Exists(vendor)) return vendor;
            }
            string cwd = Directory.GetCurrentDirectory();
            string[] extra = new string[] {
                Path.Combine(Path.Combine(Path.Combine(cwd, "desktop"), "vendor"), "ffmpeg" + Path.DirectorySeparatorChar + "ffmpeg.exe"),
                Path.Combine(Path.Combine(Path.Combine(cwd, "desktop"), "tools"), "ffmpeg.exe"),
                Path.Combine(Path.Combine(cwd, "tools"), "ffmpeg.exe")
            };
            foreach (string candidate in extra)
            {
                if (File.Exists(candidate)) return candidate;
            }
        }
        catch { }
        return "";
    }

    public static string Quote(string value)
    {
        return "\"" + (value ?? "") + "\"";
    }

    public static string Number(double value)
    {
        return value.ToString("0.###", CultureInfo.InvariantCulture);
    }

    public static int BitrateFor(int height, int fps)
    {
        int idx = fps <= 15 ? 0 : (fps <= 30 ? 1 : (fps <= 60 ? 2 : 3));
        if (height >= 1000)
        {
            int[] rates = new int[] { 2500, 4000, 6000, 9000 };
            return rates[idx];
        }
        if (height >= 700)
        {
            int[] rates = new int[] { 1500, 2500, 3500, 5500 };
            return rates[idx];
        }
        int[] low = new int[] { 900, 1300, 1800, 3000 };
        return low[idx];
    }

    public static string EncoderArgs(string name, int bitrateK, int fps, bool forceKey)
    {
        StringBuilder sb = new StringBuilder();
        if (name == "h264_amf")
        {
            sb.Append("-c:v h264_amf -usage lowlatency -quality speed -rc cbr");
            sb.Append(" -b:v ").Append(bitrateK).Append("k -maxrate ").Append(bitrateK).Append("k -bufsize ").Append(bitrateK * 2).Append("k");
            sb.Append(" -forced_idr 1");
        }
        else if (name == "h264_mf")
        {
            sb.Append("-c:v h264_mf -rate_control cbr -scenario live_streaming");
            sb.Append(" -b:v ").Append(bitrateK).Append("k");
            sb.Append(" -bf 0");
        }
        else if (name == "libopenh264")
        {
            sb.Append("-c:v libopenh264 -b:v ").Append(bitrateK).Append("k");
            sb.Append(" -bf 0");
        }
        else
        {
            sb.Append("-c:v ").Append(name).Append(" -b:v ").Append(bitrateK).Append("k");
        }
        sb.Append(" -g ").Append(fps);
        sb.Append(" -keyint_min ").Append(fps);
        if (forceKey) sb.Append(" -force_key_frames expr:gte(t,n_forced*1)");
        return sb.ToString();
    }

    public static string EnsureEncoder()
    {
        lock (encoderLock)
        {
            if (encoderDone) return cachedEncoder;
            encoderDone = true;
            cachedEncoder = "";
            if (string.IsNullOrEmpty(ExePath)) { Log.Write("ffmpeg not found"); return ""; }
            foreach (string name in EncoderCandidates)
            {
                string err;
                string args = "-hide_banner -loglevel error -nostdin -f lavfi -i color=c=black:s=256x144:r=15 -t 0.3 " +
                    EncoderArgs(name, 400, 15, false) + " -f null -";
                int code = RunCapture(args, 12000, out err);
                if (code == 0)
                {
                    cachedEncoder = name;
                    Log.Write("selected encoder: " + name);
                    return cachedEncoder;
                }
                Log.Write("encoder " + name + " unavailable: " + FirstLine(err));
            }
            Log.Write("no working H.264 encoder found");
            return "";
        }
    }

    public static string FirstLine(string text)
    {
        if (string.IsNullOrEmpty(text)) return "";
        int idx = text.IndexOf('\n');
        string line = idx >= 0 ? text.Substring(0, idx) : text;
        line = line.Trim();
        if (line.Length > 240) line = line.Substring(0, 240);
        return line;
    }

    public static int RunCapture(string args, int timeoutMs, out string errText)
    {
        errText = "";
        if (string.IsNullOrEmpty(ExePath)) { errText = "ffmpeg not found"; return -1; }
        ProcessStartInfo psi = new ProcessStartInfo(ExePath, args);
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.RedirectStandardInput = true;
        psi.RedirectStandardOutput = true;
        psi.RedirectStandardError = true;
        Process p = new Process();
        p.StartInfo = psi;
        StringBuilder err = new StringBuilder();
        object errLock = new object();
        p.ErrorDataReceived += delegate(object s, DataReceivedEventArgs e)
        {
            if (e.Data == null) return;
            lock (errLock) { if (err.Length < 16000) err.AppendLine(e.Data); }
        };
        p.OutputDataReceived += delegate(object s, DataReceivedEventArgs e) { };
        try
        {
            p.Start();
        }
        catch (Exception ex)
        {
            errText = ex.Message;
            return -1;
        }
        try { p.StandardInput.Close(); } catch { }
        p.BeginErrorReadLine();
        p.BeginOutputReadLine();
        RegisterActive(p);
        bool exited = false;
        try
        {
            exited = p.WaitForExit(timeoutMs);
            if (exited)
            {
                try { p.WaitForExit(); } catch { }
            }
            else
            {
                try { p.Kill(); } catch { }
                try { p.WaitForExit(2000); } catch { }
            }
        }
        finally
        {
            UnregisterActive(p);
        }
        lock (errLock) { errText = err.ToString(); }
        if (!exited) return -999;
        try { return p.ExitCode; } catch { return -1; }
    }

    public static void RegisterActive(Process p)
    {
        lock (activeLock) { if (!activeProcesses.Contains(p)) activeProcesses.Add(p); }
    }

    public static void UnregisterActive(Process p)
    {
        lock (activeLock) { activeProcesses.Remove(p); }
    }

    public static void KillAllActive()
    {
        List<Process> copy;
        lock (activeLock) { copy = new List<Process>(activeProcesses); activeProcesses.Clear(); }
        foreach (Process p in copy)
        {
            try { if (!p.HasExited) p.Kill(); } catch { }
        }
    }

    // Parses `ffmpeg -hide_banner -i <file>` stderr output.
    public static ClipMeta ProbeFile(string path)
    {
        ClipMeta meta = new ClipMeta();
        if (string.IsNullOrEmpty(ExePath)) return meta;
        string err;
        RunCapture("-hide_banner -i " + Quote(path), 15000, out err);
        ParseProbeOutput(err, meta);
        return meta;
    }

    public static double VideoTbn(string path)
    {
        if (string.IsNullOrEmpty(ExePath)) return 0;
        string err;
        RunCapture("-hide_banner -i " + Quote(path), 15000, out err);
        if (string.IsNullOrEmpty(err)) return 0;
        foreach (string raw in err.Replace("\r", "").Split('\n'))
        {
            if (raw.IndexOf("Stream #", StringComparison.Ordinal) < 0 || raw.IndexOf("Video:", StringComparison.Ordinal) < 0) continue;
            Match m = Regex.Match(raw, @"(\d+)k?\s*tbn");
            if (!m.Success) return 0;
            double v = double.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture);
            if (raw.IndexOf(m.Groups[1].Value + "k tbn", StringComparison.Ordinal) >= 0) v *= 1000.0;
            return v;
        }
        return 0;
    }

    public static void ParseProbeOutput(string text, ClipMeta meta)
    {
        if (string.IsNullOrEmpty(text)) return;
        Match dm = Regex.Match(text, @"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)");
        if (dm.Success)
        {
            double h = double.Parse(dm.Groups[1].Value, CultureInfo.InvariantCulture);
            double m = double.Parse(dm.Groups[2].Value, CultureInfo.InvariantCulture);
            double s = double.Parse(dm.Groups[3].Value, CultureInfo.InvariantCulture);
            meta.DurationMs = (long)Math.Round((h * 3600 + m * 60 + s) * 1000.0);
        }
        string[] lines = text.Replace("\r", "").Split('\n');
        bool videoDone = false;
        foreach (string raw in lines)
        {
            string line = raw;
            if (!videoDone && line.IndexOf("Stream #", StringComparison.Ordinal) >= 0 && line.IndexOf("Video:", StringComparison.Ordinal) >= 0)
            {
                Match size = Regex.Match(line, @"(\d{2,5})x(\d{2,5})");
                if (size.Success)
                {
                    meta.Width = int.Parse(size.Groups[1].Value, CultureInfo.InvariantCulture);
                    meta.Height = int.Parse(size.Groups[2].Value, CultureInfo.InvariantCulture);
                }
                Match fps = Regex.Match(line, @"(\d+(?:\.\d+)?)\s*fps");
                if (!fps.Success) fps = Regex.Match(line, @"(\d+(?:\.\d+)?)\s*tbr");
                if (fps.Success)
                {
                    double f = double.Parse(fps.Groups[1].Value, CultureInfo.InvariantCulture);
                    meta.Fps = (int)Math.Round(f);
                }
                videoDone = true;
            }
            if (line.IndexOf("Stream #", StringComparison.Ordinal) >= 0 && line.IndexOf("Audio:", StringComparison.Ordinal) >= 0)
            {
                meta.HasAudio = true;
            }
        }
    }
}

static class ClipStore
{
    public static bool IsSafeId(string id)
    {
        if (string.IsNullOrEmpty(id) || id.Length > 128) return false;
        if (id == "." || id == "..") return false;
        for (int i = 0; i < id.Length; i++)
        {
            char c = id[i];
            bool ok = (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '.' || c == '_' || c == '-';
            if (!ok) return false;
        }
        return true;
    }

    public static string SanitizeBase(string raw)
    {
        if (string.IsNullOrEmpty(raw)) return "";
        StringBuilder sb = new StringBuilder();
        bool lastDash = false;
        foreach (char c in raw.Trim())
        {
            bool ok = (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '.' || c == '_' || c == '-';
            if (ok)
            {
                sb.Append(c);
                lastDash = (c == '-');
            }
            else if (!lastDash)
            {
                sb.Append('-');
                lastDash = true;
            }
        }
        string s = sb.ToString();
        while (s.Length > 0 && (s[0] == '-' || s[0] == '.')) s = s.Substring(1);
        while (s.Length > 0 && (s[s.Length - 1] == '-' || s[s.Length - 1] == '.' || s[s.Length - 1] == ' ')) s = s.Substring(0, s.Length - 1);
        if (s.Length > 100) s = s.Substring(0, 100);
        while (s.Length > 0 && (s[s.Length - 1] == '-' || s[s.Length - 1] == '.')) s = s.Substring(0, s.Length - 1);
        if (s == "." || s == "..") return "";
        return s;
    }

    public static string UniqueId(string dir, string baseId)
    {
        string b = baseId;
        int n = 2;
        while (File.Exists(Path.Combine(dir, b + ".mp4")) || File.Exists(Path.Combine(dir, b + ".mp4.part")))
        {
            b = baseId + "-" + n;
            n++;
            if (n > 1000) break;
        }
        return b;
    }

    public static string SidecarPath(string dir, string id)
    {
        return Path.Combine(dir, id + ".json");
    }

    public static string ClipPath(string dir, string id)
    {
        return Path.Combine(dir, id + ".mp4");
    }

    public static void WriteSidecar(string dir, ClipMeta meta)
    {
        try
        {
            string target = SidecarPath(dir, meta.Id);
            string temp = target + ".tmp";
            File.WriteAllText(temp, Json.Stringify(meta.ToJson()), new UTF8Encoding(false));
            if (File.Exists(target)) File.Delete(target);
            File.Move(temp, target);
        }
        catch (Exception ex)
        {
            Log.Write("sidecar write failed: " + ex.Message);
        }
    }

    public static ClipMeta LoadClipMeta(string dir, string id, FileInfo file)
    {
        ClipMeta meta = null;
        string sidecar = SidecarPath(dir, id);
        try
        {
            if (File.Exists(sidecar))
            {
                object parsed = Json.Parse(File.ReadAllText(sidecar, Encoding.UTF8));
                Dictionary<string, object> d = parsed as Dictionary<string, object>;
                if (d != null)
                {
                    ClipMeta m = new ClipMeta();
                    m.Id = id;
                    m.FileName = id + ".mp4";
                    m.CreatedAt = Param.GetString(d, "createdAt", "");
                    m.DurationMs = Param.GetLong(d, "durationMs", 0);
                    m.Width = (int)Param.GetLong(d, "width", 0);
                    m.Height = (int)Param.GetLong(d, "height", 0);
                    m.Fps = (int)Param.GetLong(d, "fps", 0);
                    m.HasAudio = Param.GetBool(d, "hasAudio", false);
                    if (m.DurationMs > 0 && m.Width > 0 && m.Height > 0) meta = m;
                }
            }
        }
        catch { }
        if (meta == null)
        {
            ClipMeta probed = FfmpegUtil.ProbeFile(file.FullName);
            meta = new ClipMeta();
            meta.Id = id;
            meta.FileName = id + ".mp4";
            meta.CreatedAt = file.CreationTimeUtc.ToString("o");
            meta.DurationMs = probed.DurationMs;
            meta.Width = probed.Width;
            meta.Height = probed.Height;
            meta.Fps = probed.Fps;
            meta.HasAudio = probed.HasAudio;
            if (meta.DurationMs > 0 && meta.Width > 0)
            {
                meta.SizeBytes = file.Length;
                WriteSidecar(dir, meta);
            }
        }
        meta.SizeBytes = file.Length;
        if (string.IsNullOrEmpty(meta.CreatedAt)) meta.CreatedAt = file.CreationTimeUtc.ToString("o");
        meta.Id = id;
        meta.FileName = id + ".mp4";
        return meta;
    }

    public static ClipMeta RequireClip(string dir, string id)
    {
        if (!IsSafeId(id)) throw new HostException("invalid id");
        string path = ClipPath(dir, id);
        if (!File.Exists(path)) throw new HostException("clip not found: " + id);
        FileInfo fi = new FileInfo(path);
        return LoadClipMeta(dir, id, fi);
    }
}

static class WindowFinder
{
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)]
    public struct POINT { public int X, Y; }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct MONITORINFOEX
    {
        public int cbSize;
        public RECT rcMonitor;
        public RECT rcWork;
        public uint dwFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string szDevice;
    }

    delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
    delegate bool EnumMonitorsProc(IntPtr hMon, IntPtr hdc, ref RECT rect, IntPtr data);

    [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextLength(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr hWnd, out RECT rect);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr hWnd, ref POINT point);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hWnd, uint flags);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr hMon, ref MONITORINFOEX info);
    [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr clip, EnumMonitorsProc cb, IntPtr data);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);

    public const string ScreenTitle = "Весь экран";

    public static void EnableDpiAwareness()
    {
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); return; } catch { }
        try { SetProcessDPIAware(); } catch { }
    }

    public static bool IsKeyDown(int vk)
    {
        if (vk <= 0 || vk >= 256) return false;
        return (GetAsyncKeyState(vk) & 0x8000) != 0;
    }

    public static WindowInfo Find()
    {
        WindowInfo best = null;
        long bestArea = -1;
        EnumWindowsProc cb = delegate(IntPtr hWnd, IntPtr lParam)
        {
            try
            {
                if (!IsWindowVisible(hWnd) || IsIconic(hWnd)) return true;
                if (GetWindowTextLength(hWnd) <= 0) return true;
                StringBuilder sb = new StringBuilder(512);
                GetWindowText(hWnd, sb, 512);
                string title = sb.ToString();
                RECT wr;
                if (!GetWindowRect(hWnd, out wr)) return true;
                int ww = wr.Right - wr.Left;
                int wh = wr.Bottom - wr.Top;
                if (ww < 160 || wh < 120) return true;
                uint pid;
                GetWindowThreadProcessId(hWnd, out pid);
                string procName = "";
                try { if (pid != 0) procName = Process.GetProcessById((int)pid).ProcessName; } catch { }
                bool titleMatch = title.IndexOf("albion", StringComparison.OrdinalIgnoreCase) >= 0;
                bool procMatch = procName.IndexOf("albion", StringComparison.OrdinalIgnoreCase) >= 0;
                if (!titleMatch && !procMatch) return true;
                if (!titleMatch && string.IsNullOrEmpty(title)) return true;
                long area = (long)ww * (long)wh;
                if (area > bestArea)
                {
                    RECT cr;
                    if (!GetClientRect(hWnd, out cr)) return true;
                    POINT origin = new POINT();
                    origin.X = 0; origin.Y = 0;
                    if (!ClientToScreen(hWnd, ref origin)) return true;
                    int x = origin.X, y = origin.Y;
                    int w = cr.Right - cr.Left, h = cr.Bottom - cr.Top;
                    if (w < 64 || h < 64) return true;
                    IntPtr mon = MonitorFromWindow(hWnd, 2);
                    MONITORINFOEX mi = new MONITORINFOEX();
                    mi.cbSize = Marshal.SizeOf(typeof(MONITORINFOEX));
                    int ml = 0, mt = 0, mr = 1920, mb = 1080;
                    if (mon != IntPtr.Zero && GetMonitorInfo(mon, ref mi))
                    {
                        ml = mi.rcMonitor.Left; mt = mi.rcMonitor.Top;
                        mr = mi.rcMonitor.Right; mb = mi.rcMonitor.Bottom;
                    }
                    int left = Math.Max(x, ml);
                    int top = Math.Max(y, mt);
                    int right = Math.Min(x + w, mr);
                    int bottom = Math.Min(y + h, mb);
                    int cw = right - left, ch = bottom - top;
                    if (cw < 64 || ch < 64) return true;
                    int monIndex = MonitorIndex(mon);
                    WindowInfo info = new WindowInfo();
                    info.Hwnd = hWnd;
                    info.Title = title;
                    info.X = left; info.Y = top; info.Width = cw; info.Height = ch;
                    info.MonitorLeft = ml; info.MonitorTop = mt;
                    info.MonitorIndex = monIndex;
                    info.Signature = left + "," + top + "," + cw + "," + ch + "," + monIndex;
                    best = info;
                    bestArea = area;
                }
            }
            catch { }
            return true;
        };
        try { EnumWindows(cb, IntPtr.Zero); } catch { }
        return best;
    }

    // Primary monitor rectangle for "screen" capture mode. Independent of Albion window state.
    public static WindowInfo FindScreen()
    {
        WindowInfo primary = null;
        WindowInfo fallback = null;
        int index = 0;
        EnumMonitorsProc cb = delegate(IntPtr hMon, IntPtr hdc, ref RECT rect, IntPtr data)
        {
            int current = index++;
            try
            {
                MONITORINFOEX mi = new MONITORINFOEX();
                mi.cbSize = Marshal.SizeOf(typeof(MONITORINFOEX));
                if (!GetMonitorInfo(hMon, ref mi)) return true;
                int left = mi.rcMonitor.Left;
                int top = mi.rcMonitor.Top;
                int w = mi.rcMonitor.Right - left;
                int h = mi.rcMonitor.Bottom - top;
                if (w <= 0 || h <= 0) return true;
                WindowInfo info = new WindowInfo();
                info.Hwnd = IntPtr.Zero;
                info.Title = ScreenTitle;
                info.X = left; info.Y = top; info.Width = w; info.Height = h;
                info.MonitorLeft = left; info.MonitorTop = top;
                info.MonitorIndex = current;
                info.Signature = "screen:" + left + "," + top + "," + w + "," + h;
                if (fallback == null) fallback = info;
                bool isPrimary = (mi.dwFlags & 1u) != 0;
                if (isPrimary)
                {
                    primary = info;
                    return false;
                }
            }
            catch { }
            return true;
        };
        try { EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, cb, IntPtr.Zero); } catch { }
        if (primary != null) return primary;
        if (fallback != null) return fallback;
        int sw = 0, sh = 0;
        try { sw = GetSystemMetrics(0); sh = GetSystemMetrics(1); } catch { }
        if (sw <= 0 || sh <= 0) return null;
        WindowInfo info2 = new WindowInfo();
        info2.Hwnd = IntPtr.Zero;
        info2.Title = ScreenTitle;
        info2.X = 0; info2.Y = 0; info2.Width = sw; info2.Height = sh;
        info2.MonitorLeft = 0; info2.MonitorTop = 0; info2.MonitorIndex = 0;
        info2.Signature = "screen:0,0," + sw + "," + sh;
        return info2;
    }

    static int MonitorIndex(IntPtr target)
    {
        List<IntPtr> monitors = new List<IntPtr>();
        EnumMonitorsProc cb = delegate(IntPtr hMon, IntPtr hdc, ref RECT rect, IntPtr data)
        {
            monitors.Add(hMon);
            return true;
        };
        try { EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, cb, IntPtr.Zero); } catch { }
        for (int i = 0; i < monitors.Count; i++)
        {
            if (monitors[i] == target) return i;
        }
        return 0;
    }
}

class WindowInfo
{
    public IntPtr Hwnd;
    public string Title = "";
    public int X, Y, Width, Height;
    public int MonitorLeft, MonitorTop, MonitorIndex;
    public string Signature = "";
}

// Canonical hotkey string: modifiers Ctrl, Alt, Shift (in that order), then key.
// Function keys F1..F12 may be used alone; any other key requires at least one modifier.
class HotkeyDef
{
    public bool Ctrl, Alt, Shift;
    public int Vk;
    public string Canonical = "F10";

    public string Signature
    {
        get { return (Ctrl ? "C" : "-") + (Alt ? "A" : "-") + (Shift ? "S" : "-") + ":" + Vk; }
    }

    public static HotkeyDef Parse(string text)
    {
        if (string.IsNullOrEmpty(text)) return null;
        string s = text.Trim();
        if (s.Length == 0 || s.Length > 64) return null;
        string[] parts = s.Split('+');
        bool ctrl = false, alt = false, shift = false;
        int vk = 0;
        string keyName = null;
        foreach (string raw in parts)
        {
            string token = raw.Trim().ToUpperInvariant();
            if (token.Length == 0) return null;
            if (token == "CTRL" || token == "CONTROL")
            {
                if (ctrl || keyName != null) return null;
                ctrl = true;
                continue;
            }
            if (token == "ALT")
            {
                if (alt || keyName != null) return null;
                alt = true;
                continue;
            }
            if (token == "SHIFT")
            {
                if (shift || keyName != null) return null;
                shift = true;
                continue;
            }
            if (keyName != null) return null;
            if (!TryKey(token, out vk, out keyName)) return null;
        }
        if (keyName == null) return null;
        bool isFunctionKey = vk >= 0x70 && vk <= 0x7B;
        if (!isFunctionKey && !ctrl && !alt && !shift) return null;
        HotkeyDef def = new HotkeyDef();
        def.Ctrl = ctrl;
        def.Alt = alt;
        def.Shift = shift;
        def.Vk = vk;
        def.Canonical = (ctrl ? "Ctrl+" : "") + (alt ? "Alt+" : "") + (shift ? "Shift+" : "") + keyName;
        return def;
    }

    static bool TryKey(string token, out int vk, out string name)
    {
        vk = 0;
        name = "";
        switch (token)
        {
            case "INSERT": vk = 0x2D; name = "Insert"; return true;
            case "DELETE": vk = 0x2E; name = "Delete"; return true;
            case "HOME": vk = 0x24; name = "Home"; return true;
            case "END": vk = 0x23; name = "End"; return true;
            case "PAGEUP": vk = 0x21; name = "PageUp"; return true;
            case "PAGEDOWN": vk = 0x22; name = "PageDown"; return true;
            case "SPACE": vk = 0x20; name = "Space"; return true;
        }
        if (token.Length == 1)
        {
            char c = token[0];
            if (c >= 'A' && c <= 'Z') { vk = 0x41 + (c - 'A'); name = token; return true; }
            if (c >= '0' && c <= '9') { vk = 0x30 + (c - '0'); name = token; return true; }
            return false;
        }
        if (token.Length >= 2 && token.Length <= 3 && token[0] == 'F')
        {
            int n;
            if (!int.TryParse(token.Substring(1), NumberStyles.None, CultureInfo.InvariantCulture, out n)) return false;
            if (n < 1 || n > 12) return false;
            vk = 0x70 + (n - 1);
            name = "F" + n.ToString(CultureInfo.InvariantCulture);
            return true;
        }
        return false;
    }
}

// ---------------- WASAPI audio ----------------

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class MMDeviceEnumeratorComObject { }

[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator
{
    [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IMMDeviceCollection devices);
    [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint);
    [PreserveSig] int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IMMDevice device);
    [PreserveSig] int RegisterEndpointNotificationCallback(IntPtr client);
    [PreserveSig] int UnregisterEndpointNotificationCallback(IntPtr client);
}

[Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceCollection
{
    [PreserveSig] int GetCount(out uint count);
    [PreserveSig] int Item(uint index, out IMMDevice device);
}

[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice
{
    [PreserveSig] int Activate(ref Guid iid, uint clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
    [PreserveSig] int OpenPropertyStore(uint access, out IPropertyStore props);
    [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    [PreserveSig] int GetState(out uint state);
}

[StructLayout(LayoutKind.Sequential)]
struct PROPERTYKEY { public Guid fmtid; public uint pid; }

[StructLayout(LayoutKind.Explicit)]
struct PROPVARIANT
{
    [FieldOffset(0)] public ushort vt;
    [FieldOffset(8)] public IntPtr ptr;
    [FieldOffset(8)] public long longVal;
}

[Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IPropertyStore
{
    [PreserveSig] int GetCount(out uint count);
    [PreserveSig] int GetAt(uint index, out PROPERTYKEY key);
    [PreserveSig] int GetValue(ref PROPERTYKEY key, out PROPVARIANT value);
    [PreserveSig] int SetValue(ref PROPERTYKEY key, ref PROPVARIANT value);
    [PreserveSig] int Commit();
}

[StructLayout(LayoutKind.Sequential, Pack = 1)]
struct WAVEFORMATEX
{
    public ushort wFormatTag;
    public ushort nChannels;
    public uint nSamplesPerSec;
    public uint nAvgBytesPerSec;
    public ushort nBlockAlign;
    public ushort wBitsPerSample;
    public ushort cbSize;
}

[Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioClient
{
    [PreserveSig] int Initialize(int shareMode, uint streamFlags, long hnsBufferDuration, long hnsPeriodicity, IntPtr format, IntPtr sessionGuid);
    [PreserveSig] int GetBufferSize(out uint frames);
    [PreserveSig] int GetStreamLatency(out long latency);
    [PreserveSig] int GetCurrentPadding(out uint frames);
    [PreserveSig] int IsFormatSupported(int shareMode, IntPtr format, out IntPtr closestMatch);
    [PreserveSig] int GetMixFormat(out IntPtr format);
    [PreserveSig] int GetDevicePeriod(out long defaultPeriod, out long minPeriod);
    [PreserveSig] int Start();
    [PreserveSig] int Stop();
    [PreserveSig] int Reset();
    [PreserveSig] int SetEventHandle(IntPtr h);
    [PreserveSig] int GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object service);
}

[Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioCaptureClient
{
    [PreserveSig] int GetBuffer(out IntPtr data, out uint numFrames, out uint flags, out ulong devPosition, out ulong qpcPosition);
    [PreserveSig] int ReleaseBuffer(uint numFrames);
    [PreserveSig] int GetNextPacketSize(out uint numFrames);
}

static class Wasapi
{
    [DllImport("ole32.dll")] static extern int PropVariantClear(ref PROPVARIANT pv);

    static readonly Guid IID_IAudioClient = new Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2");
    static readonly Guid IID_IAudioCaptureClient = new Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317");
    static readonly PROPERTYKEY PKEY_FriendlyName = new PROPERTYKEY { fmtid = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), pid = 14 };

    public static string GetFriendlyName(IMMDevice dev)
    {
        try
        {
            IPropertyStore store;
            if (dev.OpenPropertyStore(0, out store) != 0 || store == null) return "";
            PROPVARIANT pv;
            PROPERTYKEY key = PKEY_FriendlyName;
            if (store.GetValue(ref key, out pv) == 0)
            {
                string name = "";
                if (pv.vt == 31 && pv.ptr != IntPtr.Zero) name = Marshal.PtrToStringUni(pv.ptr);
                else if (pv.vt == 8 && pv.ptr != IntPtr.Zero) name = Marshal.PtrToStringBSTR(pv.ptr);
                PropVariantClear(ref pv);
                return name ?? "";
            }
        }
        catch { }
        return "";
    }

    public static Dictionary<string, object> EnumerateDevices()
    {
        List<object> outputs = new List<object>();
        List<object> inputs = new List<object>();
        try
        {
            IMMDeviceEnumerator en = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
            CollectFlow(en, 0, outputs);
            CollectFlow(en, 1, inputs);
        }
        catch (Exception ex)
        {
            Log.Write("device enumeration failed: " + ex.Message);
        }
        Dictionary<string, object> d = new Dictionary<string, object>();
        d["outputs"] = outputs;
        d["inputs"] = inputs;
        return d;
    }

    static void CollectFlow(IMMDeviceEnumerator en, int flow, List<object> target)
    {
        string defaultId = "";
        try
        {
            IMMDevice def;
            if (en.GetDefaultAudioEndpoint(flow, 0, out def) == 0 && def != null) def.GetId(out defaultId);
        }
        catch { }
        IMMDeviceCollection col;
        if (en.EnumAudioEndpoints(flow, 1, out col) != 0 || col == null) return;
        uint count;
        if (col.GetCount(out count) != 0) return;
        for (uint i = 0; i < count; i++)
        {
            IMMDevice d;
            if (col.Item(i, out d) != 0 || d == null) continue;
            string id;
            if (d.GetId(out id) != 0 || string.IsNullOrEmpty(id)) continue;
            string name = GetFriendlyName(d);
            if (string.IsNullOrEmpty(name)) name = id;
            Dictionary<string, object> item = new Dictionary<string, object>();
            item["id"] = id;
            item["name"] = name;
            item["isDefault"] = (id == defaultId);
            target.Add(item);
        }
    }

    public static string ResolveDeviceId(string requested, bool loopback, out IMMDevice device, out string error)
    {
        device = null;
        error = "";
        try
        {
            IMMDeviceEnumerator en = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
            int hr;
            if (string.IsNullOrEmpty(requested) || requested == "default")
            {
                hr = en.GetDefaultAudioEndpoint(loopback ? 0 : 1, 0, out device);
            }
            else
            {
                hr = en.GetDevice(requested, out device);
            }
            if (hr != 0 || device == null)
            {
                error = "device not available (0x" + hr.ToString("X8") + ")";
                return null;
            }
            string id;
            if (device.GetId(out id) != 0 || string.IsNullOrEmpty(id)) { error = "device id unavailable"; return null; }
            return id;
        }
        catch (Exception ex)
        {
            error = ex.Message;
            return null;
        }
    }
}

class FloatRing
{
    readonly float[] buf;
    readonly int cap;
    int head;
    int count;

    public FloatRing(int capacityFrames)
    {
        cap = capacityFrames;
        buf = new float[capacityFrames * 2];
    }

    public int CountFrames { get { return count; } }

    public void Push(float[] src, int frames)
    {
        if (frames <= 0) return;
        if (frames > cap)
        {
            int skip = frames - cap;
            Array.Copy(src, skip * 2, buf, 0, cap * 2);
            head = 0;
            count = cap;
            return;
        }
        int free = cap - count;
        if (frames > free)
        {
            int drop = frames - free;
            head = (head + drop) % cap;
            count -= drop;
        }
        int tail = (head + count) % cap;
        int first = Math.Min(frames, cap - tail);
        Array.Copy(src, 0, buf, tail * 2, first * 2);
        if (first < frames) Array.Copy(src, first * 2, buf, 0, (frames - first) * 2);
        count += frames;
    }

    public void PushSilence(int frames)
    {
        if (frames <= 0) return;
        if (frames > cap) frames = cap;
        int free = cap - count;
        if (frames > free)
        {
            int drop = frames - free;
            head = (head + drop) % cap;
            count -= drop;
        }
        int tail = (head + count) % cap;
        int first = Math.Min(frames, cap - tail);
        Array.Clear(buf, tail * 2, first * 2);
        if (first < frames) Array.Clear(buf, 0, (frames - first) * 2);
        count += frames;
    }

    public void MixInto(float[] dst, int frames, float gain)
    {
        int n = Math.Min(frames, count);
        if (gain == 0f) n = 0;
        for (int i = 0; i < n; i++)
        {
            int idx = ((head + i) % cap) * 2;
            dst[i * 2] += buf[idx] * gain;
            dst[i * 2 + 1] += buf[idx + 1] * gain;
        }
        head = (head + n) % cap;
        count -= n;
    }
}

class WasapiChannel
{
    IAudioClient client;
    IAudioCaptureClient capture;
    bool started;
    public FloatRing Ring = new FloatRing(24000);
    public string Error = "";

    public bool Open(string deviceId, bool loopback)
    {
        IMMDevice dev;
        string err;
        string resolved = Wasapi.ResolveDeviceId(deviceId, loopback, out dev, out err);
        if (resolved == null) { Error = err; return false; }
        Guid iid = new Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2");
        object obj;
        int hr = dev.Activate(ref iid, 23, IntPtr.Zero, out obj);
        if (hr != 0 || obj == null) { Error = "activate failed 0x" + hr.ToString("X8"); return false; }
        client = (IAudioClient)obj;
        WAVEFORMATEX wfx = new WAVEFORMATEX();
        wfx.wFormatTag = 3;
        wfx.nChannels = 2;
        wfx.nSamplesPerSec = 48000;
        wfx.wBitsPerSample = 32;
        wfx.nBlockAlign = 8;
        wfx.nAvgBytesPerSec = 48000 * 8;
        wfx.cbSize = 0;
        IntPtr fmt = Marshal.AllocCoTaskMem(Marshal.SizeOf(typeof(WAVEFORMATEX)));
        Marshal.StructureToPtr(wfx, fmt, false);
        uint flags = 0x80000000u | 0x08000000u; // AUTOCONVERTPCM | SRC_DEFAULT_QUALITY
        if (loopback) flags |= 0x00020000u;
        hr = client.Initialize(0, flags, 1000000, 0, fmt, IntPtr.Zero);
        Marshal.FreeCoTaskMem(fmt);
        if (hr != 0)
        {
            Error = "format init failed 0x" + hr.ToString("X8");
            return false;
        }
        Guid cap = new Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317");
        object capObj;
        hr = client.GetService(ref cap, out capObj);
        if (hr != 0 || capObj == null) { Error = "capture service failed 0x" + hr.ToString("X8"); return false; }
        capture = (IAudioCaptureClient)capObj;
        hr = client.Start();
        if (hr != 0) { Error = "start failed 0x" + hr.ToString("X8"); return false; }
        started = true;
        return true;
    }

    public void Drain()
    {
        if (capture == null) return;
        for (int guard = 0; guard < 64; guard++)
        {
            uint pending;
            int hr = capture.GetNextPacketSize(out pending);
            if (hr != 0 || pending == 0) break;
            IntPtr data;
            uint frames;
            uint flags;
            ulong devPos, qpcPos;
            hr = capture.GetBuffer(out data, out frames, out flags, out devPos, out qpcPos);
            if (hr != 0) break;
            try
            {
                if (frames > 0)
                {
                    int n = (int)Math.Min(frames, 48000u);
                    if ((flags & 2u) != 0 || data == IntPtr.Zero)
                    {
                        Ring.PushSilence(n);
                    }
                    else
                    {
                        float[] tmp = new float[n * 2];
                        Marshal.Copy(data, tmp, 0, n * 2);
                        Ring.Push(tmp, n);
                    }
                }
            }
            catch { }
            try { capture.ReleaseBuffer(frames); } catch { }
        }
    }

    public void Close()
    {
        try { if (client != null && started) client.Stop(); } catch { }
        started = false;
        try { if (capture != null) Marshal.ReleaseComObject(capture); } catch { }
        try { if (client != null) Marshal.ReleaseComObject(client); } catch { }
        capture = null;
        client = null;
    }
}

class AudioMixer
{
    WasapiChannel outputCh;
    WasapiChannel micCh;
    public volatile int GameVolume = 100;
    public volatile int MicVolume = 100;
    Thread thread;
    volatile bool stopping;
    Stream target;
    long framesWritten;

    public bool HasAny { get { return outputCh != null || micCh != null; } }

    public bool Open(string audioOutput, string audioInput, out string warning)
    {
        List<string> warns = new List<string>();
        if (!string.IsNullOrEmpty(audioOutput) && audioOutput != "none")
        {
            try
            {
                WasapiChannel ch = new WasapiChannel();
                if (ch.Open(audioOutput, true)) outputCh = ch;
                else warns.Add("Звук игры недоступен: " + (string.IsNullOrEmpty(ch.Error) ? "ошибка устройства" : ch.Error));
            }
            catch (Exception ex) { warns.Add("Звук игры недоступен: " + ex.Message); }
        }
        if (!string.IsNullOrEmpty(audioInput) && audioInput != "none")
        {
            try
            {
                WasapiChannel ch = new WasapiChannel();
                if (ch.Open(audioInput, false)) micCh = ch;
                else warns.Add("Микрофон недоступен: " + (string.IsNullOrEmpty(ch.Error) ? "ошибка устройства" : ch.Error));
            }
            catch (Exception ex) { warns.Add("Микрофон недоступен: " + ex.Message); }
        }
        warning = string.Join("; ", warns.ToArray());
        return HasAny;
    }

    public void Start(Stream stream)
    {
        target = stream;
        stopping = false;
        thread = new Thread(MixLoop);
        thread.IsBackground = true;
        thread.Name = "replay-audio-mixer";
        thread.Start();
    }

    void DrainAll()
    {
        if (outputCh != null)
        {
            try { outputCh.Drain(); } catch { }
        }
        if (micCh != null)
        {
            try { micCh.Drain(); } catch { }
        }
    }

    int PendingFrames()
    {
        int n = 0;
        if (outputCh != null) n += outputCh.Ring.CountFrames;
        if (micCh != null) n += micCh.Ring.CountFrames;
        return n;
    }

    void MixLoop()
    {
        try
        {
            Stopwatch primed = Stopwatch.StartNew();
            while (!stopping)
            {
                DrainAll();
                if (PendingFrames() >= 960 || primed.ElapsedMilliseconds > 250) break;
                Thread.Sleep(5);
            }
            if (stopping) return;
            Stopwatch clock = Stopwatch.StartNew();
            while (!stopping)
            {
                DrainAll();
                long targetFrames = (long)(clock.Elapsed.TotalSeconds * 48000.0);
                while (!stopping && framesWritten < targetFrames)
                {
                    int chunk = (int)Math.Min(targetFrames - framesWritten, 4800L);
                    if (chunk <= 0) break;
                    float[] mix = new float[chunk * 2];
                    float gGain = GameVolume / 100f;
                    float mGain = MicVolume / 100f;
                    if (outputCh != null) outputCh.Ring.MixInto(mix, chunk, gGain);
                    if (micCh != null) micCh.Ring.MixInto(mix, chunk, mGain);
                    for (int i = 0; i < mix.Length; i++)
                    {
                        float v = mix[i];
                        if (v > 1f) v = 1f;
                        else if (v < -1f) v = -1f;
                        mix[i] = v;
                    }
                    byte[] bytes = new byte[chunk * 8];
                    Buffer.BlockCopy(mix, 0, bytes, 0, bytes.Length);
                    try
                    {
                        target.Write(bytes, 0, bytes.Length);
                        target.Flush();
                    }
                    catch { stopping = true; break; }
                    framesWritten += chunk;
                }
                if (stopping) break;
                Thread.Sleep(5);
            }
        }
        catch (Exception ex)
        {
            Log.Write("audio mixer stopped: " + ex.Message);
        }
    }

    public void Stop()
    {
        stopping = true;
        Thread t = thread;
        if (t != null)
        {
            try { t.Join(1500); } catch { }
            thread = null;
        }
        try { if (outputCh != null) outputCh.Close(); } catch { }
        try { if (micCh != null) micCh.Close(); } catch { }
        outputCh = null;
        micCh = null;
    }
}

// ---------------- capture session ----------------

class ProcessCollector
{
    readonly object sync = new object();
    readonly List<string> lines = new List<string>();

    public void Attach(Process p)
    {
        p.ErrorDataReceived += delegate(object s, DataReceivedEventArgs e)
        {
            if (e.Data == null) return;
            string line = e.Data.Trim();
            if (line.Length == 0) return;
            if (line.Length > 400) line = line.Substring(0, 400);
            lock (sync)
            {
                lines.Add(line);
                if (lines.Count > 30) lines.RemoveAt(0);
            }
            Log.Write("ffmpeg: " + line);
        };
    }

    public string Tail(int count)
    {
        lock (sync)
        {
            int start = Math.Max(0, lines.Count - count);
            return string.Join(" | ", lines.GetRange(start, lines.Count - start).ToArray());
        }
    }
}

class CaptureSession
{
    public Process Ffmpeg;
    public ProcessCollector Collector;
    public AudioMixer Mixer;
    public WindowInfo Window;
    public string ConfigKey = "";
    public string SegDir = "";
    public string Encoder = "";
    public bool UseDda;
    public DateTime StartedUtc;

    public bool IsAlive
    {
        get
        {
            try { return Ffmpeg != null && !Ffmpeg.HasExited; }
            catch { return false; }
        }
    }
}

class WorkQueue
{
    readonly Queue<Action> queue = new Queue<Action>();
    readonly object sync = new object();
    Thread thread;
    bool stopped;

    public WorkQueue(string name)
    {
        thread = new Thread(Loop);
        thread.IsBackground = true;
        thread.Name = name;
        thread.Start();
    }

    public void Enqueue(Action action)
    {
        lock (sync)
        {
            queue.Enqueue(action);
            Monitor.Pulse(sync);
        }
    }

    void Loop()
    {
        while (true)
        {
            Action next = null;
            lock (sync)
            {
                while (queue.Count == 0 && !stopped) Monitor.Wait(sync);
                if (stopped && queue.Count == 0) return;
                next = queue.Dequeue();
            }
            try { next(); }
            catch (Exception ex) { Log.Write("worker error: " + ex); }
        }
    }

    public void Stop()
    {
        lock (sync)
        {
            stopped = true;
            Monitor.PulseAll(sync);
        }
    }
}

// ---------------- save notification ----------------

// Short toast + system sound after a clip is saved. Runs on its own STA thread so the
// blocking protocol loop in Main never has to host a WinForms message loop.
static class ReplayNotify
{
    // Soft synthesized chime (E5-G5-C6 bell arpeggio) cached as a 16-bit mono WAV.
    static readonly object soundLock = new object();
    static byte[] savedSoundWav;
    static SoundPlayer savedSoundPlayer;
    static int enabledState; // 0 = unknown, 1 = enabled, 2 = disabled

    public static bool IsEnabled()
    {
        int current = enabledState;
        if (current != 0) return current == 1;
        bool on = true;
        try
        {
            string raw = Environment.GetEnvironmentVariable("AO_LIANA_REPLAY_NOTIFY");
            if (!string.IsNullOrEmpty(raw))
            {
                string value = raw.Trim().ToLowerInvariant();
                if (value == "0" || value == "false" || value == "off" || value == "no") on = false;
            }
        }
        catch { }
        enabledState = on ? 1 : 2;
        return on;
    }

    // Plays the cached soft chime asynchronously; falls back to the system sound on failure.
    static void PlaySavedSound()
    {
        try
        {
            byte[] wav = savedSoundWav;
            if (wav == null)
            {
                wav = BuildSavedSound();
                savedSoundWav = wav;
            }
            lock (soundLock)
            {
                try
                {
                    if (savedSoundPlayer != null) { savedSoundPlayer.Stop(); savedSoundPlayer.Dispose(); }
                }
                catch { }
                SoundPlayer player = new SoundPlayer(new MemoryStream(wav, false));
                savedSoundPlayer = player;
                player.Play(); // async, does not block notify/protocol threads
            }
        }
        catch (Exception ex)
        {
            Log.Write("notify sound failed: " + ex.Message);
            try { SystemSounds.Asterisk.Play(); } catch { }
        }
    }

    // Synthesizes a short, soft three-note bell arpeggio (E5, G5, C6): 16-bit PCM mono,
    // 44100 Hz, ~0.55 s, ~10 ms attack, exponential decay, peak normalized to 0.30 FS.
    static byte[] BuildSavedSound()
    {
        const int rate = 44100;
        const double duration = 0.55;
        const double attack = 0.010;
        const double decayTau = 0.16;
        const double peakTarget = 0.30;
        int samples = (int)Math.Round(rate * duration);
        double[] buf = new double[samples];
        double[] freqs = { 659.255, 783.991, 1046.502 }; // E5, G5, C6
        double[] offsets = { 0.0, 0.055, 0.11 };
        double[] amps = { 1.0, 0.85, 0.9 };
        for (int n = 0; n < freqs.Length; n++)
        {
            double f = freqs[n];
            int start = (int)Math.Round(offsets[n] * rate);
            for (int i = start; i < samples; i++)
            {
                double t = (i - start) / (double)rate;
                double env = t < attack ? t / attack : Math.Exp(-(t - attack) / decayTau);
                double phase = 2.0 * Math.PI * f * t;
                double tone = Math.Sin(phase) + 0.22 * Math.Sin(2.0 * phase) + 0.06 * Math.Sin(3.0 * phase);
                buf[i] += amps[n] * env * tone;
            }
        }
        double peak = 0.0;
        for (int i = 0; i < samples; i++) peak = Math.Max(peak, Math.Abs(buf[i]));
        double gain = peak > 0.0 ? peakTarget / peak : 0.0;
        int fadeOut = (int)Math.Round(rate * 0.03);
        int dataBytes = samples * 2;
        byte[] wav = new byte[44 + dataBytes];
        // RIFF header
        WriteAscii(wav, 0, "RIFF");
        WriteUInt32(wav, 4, (uint)(36 + dataBytes));
        WriteAscii(wav, 8, "WAVE");
        WriteAscii(wav, 12, "fmt ");
        WriteUInt32(wav, 16, 16);
        WriteUInt16(wav, 20, 1); // PCM
        WriteUInt16(wav, 22, 1); // mono
        WriteUInt32(wav, 24, (uint)rate);
        WriteUInt32(wav, 28, (uint)(rate * 2));
        WriteUInt16(wav, 32, 2); // block align
        WriteUInt16(wav, 34, 16); // bits per sample
        WriteAscii(wav, 36, "data");
        WriteUInt32(wav, 40, (uint)dataBytes);
        for (int i = 0; i < samples; i++)
        {
            double v = buf[i] * gain;
            if (i >= samples - fadeOut) v *= (samples - 1 - i) / (double)fadeOut;
            if (v > 1.0) v = 1.0;
            if (v < -1.0) v = -1.0;
            short pcm = (short)Math.Round(v * 32767.0);
            wav[44 + i * 2] = (byte)(pcm & 0xFF);
            wav[44 + i * 2 + 1] = (byte)((pcm >> 8) & 0xFF);
        }
        return wav;
    }

    static void WriteAscii(byte[] buffer, int offset, string text)
    {
        for (int i = 0; i < text.Length; i++) buffer[offset + i] = (byte)text[i];
    }

    static void WriteUInt16(byte[] buffer, int offset, ushort value)
    {
        buffer[offset] = (byte)(value & 0xFF);
        buffer[offset + 1] = (byte)((value >> 8) & 0xFF);
    }

    static void WriteUInt32(byte[] buffer, int offset, uint value)
    {
        buffer[offset] = (byte)(value & 0xFF);
        buffer[offset + 1] = (byte)((value >> 8) & 0xFF);
        buffer[offset + 2] = (byte)((value >> 16) & 0xFF);
        buffer[offset + 3] = (byte)((value >> 24) & 0xFF);
    }

    public static void ClipSaved(string fileName)
    {
        if (!IsEnabled()) return;
        try
        {
            string name = fileName ?? "";
            Thread thread = new Thread(delegate()
            {
                try
                {
                    PlaySavedSound();
                    using (ReplayToastForm form = new ReplayToastForm(name))
                    {
                        Application.Run(form);
                    }
                }
                catch (Exception ex) { Log.Write("notify failed: " + ex.Message); }
            });
            thread.SetApartmentState(ApartmentState.STA);
            thread.IsBackground = true;
            thread.Name = "replay-notify";
            thread.Start();
        }
        catch (Exception ex)
        {
            Log.Write("notify start failed: " + ex.Message);
        }
    }
}

sealed class ReplayToastForm : Form
{
    private readonly string fileName;
    private readonly System.Windows.Forms.Timer closeTimer = new System.Windows.Forms.Timer();
    private readonly float dpiScale = 1f;
    private readonly Font titleFont;
    private readonly Font fileFont;
    private const int WmMouseActivate = 0x0021;

    protected override bool ShowWithoutActivation { get { return true; } }

    protected override CreateParams CreateParams
    {
        get
        {
            CreateParams cp = base.CreateParams;
            cp.ExStyle |= 0x08000000 | 0x00000080 | 0x00000020; // WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | WS_EX_TRANSPARENT
            return cp;
        }
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == WmMouseActivate) { m.Result = (IntPtr)3; return; }
        base.WndProc(ref m);
    }

    public ReplayToastForm(string fileName)
    {
        this.fileName = fileName ?? "";
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        BackColor = Color.FromArgb(18, 22, 29);
        Opacity = 0.93;
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
        try
        {
            using (Graphics g = Graphics.FromHwnd(IntPtr.Zero))
            {
                float s = g.DpiX / 96f;
                if (s > 0f) dpiScale = s;
            }
        }
        catch { dpiScale = 1f; }
        titleFont = new Font("Segoe UI", 14f * dpiScale, FontStyle.Bold, GraphicsUnit.Pixel);
        fileFont = new Font("Segoe UI", 11.5f * dpiScale, FontStyle.Regular, GraphicsUnit.Pixel);
        int width = (int)Math.Round(340 * dpiScale);
        int height = (int)Math.Round(64 * dpiScale);
        Rectangle area = Screen.PrimaryScreen.WorkingArea;
        int margin = (int)Math.Round(16 * dpiScale);
        int x = area.Right - width - margin;
        int y = area.Top + margin;
        if (x < area.Left) x = area.Left;
        if (y + height > area.Bottom) y = Math.Max(area.Top, area.Bottom - height);
        Bounds = new Rectangle(x, y, width, height);
        try
        {
            using (GraphicsPath path = RoundedRect(new Rectangle(0, 0, width, height), 10f * dpiScale))
            {
                Region = new Region(path);
            }
        }
        catch { }
        closeTimer.Interval = 2600;
        closeTimer.Tick += delegate { closeTimer.Stop(); Close(); };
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

    protected override void OnShown(EventArgs e)
    {
        base.OnShown(e);
        closeTimer.Start();
    }

    protected override void OnPaintBackground(PaintEventArgs e) { }

    protected override void OnPaint(PaintEventArgs e)
    {
        Graphics g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        Rectangle rect = new Rectangle(0, 0, ClientSize.Width, ClientSize.Height);
        if (rect.Width <= 0 || rect.Height <= 0) return;
        Rectangle inner = new Rectangle(0, 0, Math.Max(1, rect.Width - 1), Math.Max(1, rect.Height - 1));
        using (GraphicsPath card = RoundedRect(inner, 10f * dpiScale))
        using (SolidBrush fill = new SolidBrush(Color.FromArgb(18, 22, 29)))
        using (Pen border = new Pen(Color.FromArgb(95, 211, 216), Math.Max(1f, dpiScale)))
        {
            g.FillPath(fill, card);
            g.DrawPath(border, card);
        }
        int pad = (int)Math.Round(16 * dpiScale);
        int textW = Math.Max(1, ClientSize.Width - pad * 2);
        TextRenderer.DrawText(g, "Откат сохранён", titleFont,
            new Rectangle(pad, (int)Math.Round(11 * dpiScale), textW, (int)Math.Round(20 * dpiScale)),
            Color.FromArgb(243, 246, 250), TextFormatFlags.Left | TextFormatFlags.NoPrefix | TextFormatFlags.EndEllipsis);
        TextRenderer.DrawText(g, fileName, fileFont,
            new Rectangle(pad, (int)Math.Round(35 * dpiScale), textW, (int)Math.Round(18 * dpiScale)),
            Color.FromArgb(95, 211, 216), TextFormatFlags.Left | TextFormatFlags.NoPrefix | TextFormatFlags.EndEllipsis);
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (!disposing) return;
        try { closeTimer.Dispose(); } catch { }
        try { titleFont.Dispose(); } catch { }
        try { fileFont.Dispose(); } catch { }
    }
}

// ---------------- engine ----------------

class ReplayEngine
{
    readonly object settingsLock = new object();
    readonly object stateLock = new object();
    readonly object sessionLock = new object();
    readonly object stdoutFlush = new object();

    ReplaySettings settings = new ReplaySettings();

    // state
    bool running;
    string status = "idle";
    bool bufferReady;
    int bufferSeconds;
    bool windowFound;
    string windowTitle = "";
    string encoder = "";
    ClipMeta lastSaved;
    string lastError = "";

    bool captureDesired;
    CaptureSession session;
    volatile bool shutdownRequested;
    int sessionCounter;

    string tempRoot;
    WorkQueue captureQueue;
    WorkQueue montageQueue;
    Thread monitorThread;
    Thread hotkeyThread;

    string pendingSig = "";
    long pendingSince;
    long nextRetryAt;
    bool ddaDisabled;
    string hotkeyPrevSig = "";
    bool hotkeyPrevDown;

    const string NotFoundMessage = "Окно Albion Online не найдено";
    const string ScreenNotFoundMessage = "Не удалось определить границы основного монитора";

    public ReplayEngine()
    {
        tempRoot = Path.Combine(Path.GetTempPath(), "ao-liana-replay-" + Process.GetCurrentProcess().Id);
        try
        {
            if (Directory.Exists(tempRoot)) Directory.Delete(tempRoot, true);
        }
        catch { }
        try { Directory.CreateDirectory(tempRoot); } catch { }
        CleanupOldTempDirs();

        captureQueue = new WorkQueue("replay-capture");
        montageQueue = new WorkQueue("replay-montage");

        monitorThread = new Thread(MonitorLoop);
        monitorThread.IsBackground = true;
        monitorThread.Name = "replay-monitor";
        monitorThread.Start();

        hotkeyThread = new Thread(HotkeyLoop);
        hotkeyThread.IsBackground = true;
        hotkeyThread.Name = "replay-hotkey";
        hotkeyThread.Start();

        Log.Write("ready; ffmpeg=" + (string.IsNullOrEmpty(FfmpegUtil.ExePath) ? "<not found>" : FfmpegUtil.ExePath));
    }

    void CleanupOldTempDirs()
    {
        try
        {
            string temp = Path.GetTempPath();
            string current = Path.GetFileName(tempRoot);
            foreach (string dir in Directory.GetDirectories(temp, "ao-liana-replay-*"))
            {
                string name = Path.GetFileName(dir);
                if (name == current) continue;
                string suffix = name.Substring("ao-liana-replay-".Length);
                int pid;
                bool stale = false;
                if (!int.TryParse(suffix, out pid)) stale = true;
                else
                {
                    try { Process.GetProcessById(pid); }
                    catch { stale = true; }
                }
                if (!stale)
                {
                    try { if (Directory.GetLastWriteTimeUtc(dir) < DateTime.UtcNow.AddHours(-24)) stale = true; }
                    catch { }
                }
                if (stale)
                {
                    try { Directory.Delete(dir, true); } catch { }
                }
            }
        }
        catch { }
    }

    public int RunProtocolLoop()
    {
        StreamReader reader = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false), false, 4096);
        string line;
        while ((line = reader.ReadLine()) != null)
        {
            line = line.Trim();
            if (line.Length == 0) continue;
            Dictionary<string, object> request = null;
            try { request = Json.Parse(line) as Dictionary<string, object>; }
            catch { continue; }
            if (request == null || !request.ContainsKey("id")) continue;
            long id = Param.GetLong(request, "id", 0);
            string method = Param.GetString(request, "method", "");
            Dictionary<string, object> prms = request.ContainsKey("params") ? request["params"] as Dictionary<string, object> : null;
            if (prms == null) prms = new Dictionary<string, object>();
            Dispatch(id, method, prms);
            if (shutdownRequested) break;
        }
        Shutdown(0);
        return 0;
    }

    void Dispatch(long id, string method, Dictionary<string, object> prms)
    {
        if (method == "state")
        {
            Protocol.SendOk(id, StateSnapshot());
            return;
        }
        if (method == "shutdown")
        {
            Protocol.SendOk(id, new Dictionary<string, object>());
            shutdownRequested = true;
            return;
        }
        if (method == "listClips")
        {
            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    Dictionary<string, object> result = new Dictionary<string, object>();
                    result["clips"] = ListClips(prms);
                    Protocol.SendOk(id, result);
                }
                catch (Exception ex) { Protocol.SendError(id, ErrorText(ex)); }
            });
            return;
        }
        if (method == "chooseFolder")
        {
            ThreadPool.QueueUserWorkItem(delegate
            {
                try { Protocol.SendOk(id, ChooseFolder(prms)); }
                catch (Exception ex) { Protocol.SendError(id, ErrorText(ex)); }
            });
            return;
        }
        if (method == "openFolder")
        {
            ThreadPool.QueueUserWorkItem(delegate
            {
                try { Protocol.SendOk(id, OpenFolder(prms)); }
                catch (Exception ex) { Protocol.SendError(id, ErrorText(ex)); }
            });
            return;
        }
        if (method == "trimClip" || method == "mergeClips" || method == "deleteClip")
        {
            montageQueue.Enqueue(delegate
            {
                try
                {
                    if (method == "trimClip") Protocol.SendOk(id, TrimClip(prms));
                    else if (method == "mergeClips") Protocol.SendOk(id, MergeClips(prms));
                    else Protocol.SendOk(id, DeleteClip(prms));
                }
                catch (Exception ex) { Protocol.SendError(id, ErrorText(ex)); }
            });
            return;
        }
        if (method == "configure" || method == "start" || method == "stop" || method == "save")
        {
            captureQueue.Enqueue(delegate
            {
                try
                {
                    object result;
                    if (method == "configure") result = Configure(prms);
                    else if (method == "start") result = StartCapture();
                    else if (method == "stop") result = StopCapture();
                    else result = SaveClip(prms, false);
                    Protocol.SendOk(id, result);
                }
                catch (Exception ex) { Protocol.SendError(id, ErrorText(ex)); }
            });
            return;
        }
        Protocol.SendError(id, "unknown method: " + method);
    }

    static string ErrorText(Exception ex)
    {
        if (ex is HostException) return ex.Message;
        Log.Write("request error: " + ex);
        return "internal error: " + ex.Message;
    }

    // ---------- state ----------

    Dictionary<string, object> StateSnapshot()
    {
        Dictionary<string, object> d = new Dictionary<string, object>();
        lock (stateLock)
        {
            d["running"] = running;
            d["status"] = status;
            d["bufferReady"] = bufferReady;
            d["bufferSeconds"] = bufferSeconds;
            d["windowFound"] = windowFound;
            d["windowTitle"] = windowTitle ?? "";
            d["encoder"] = encoder ?? "";
            d["lastSaved"] = lastSaved != null ? (object)lastSaved.ToJson() : null;
            d["lastError"] = lastError ?? "";
        }
        d["devices"] = Wasapi.EnumerateDevices();
        return d;
    }

    string ResolveOutputDir()
    {
        string dir;
        lock (settingsLock) dir = settings.OutputDir;
        if (!string.IsNullOrEmpty(dir) && dir.Trim().Length > 0) return dir.Trim();
        string videos = "";
        try { videos = Environment.GetFolderPath(Environment.SpecialFolder.MyVideos); } catch { }
        if (string.IsNullOrEmpty(videos))
        {
            string profile = Environment.GetEnvironmentVariable("USERPROFILE");
            videos = string.IsNullOrEmpty(profile) ? Directory.GetCurrentDirectory() : Path.Combine(profile, "Videos");
        }
        return Path.Combine(videos, "AO Liana Replays");
    }

    string ResolveOutputDir(Dictionary<string, object> prms)
    {
        string given = Param.GetString(prms, "outputDir", "");
        if (!string.IsNullOrEmpty(given) && given.Trim().Length > 0) return given.Trim();
        return ResolveOutputDir();
    }

    // ---------- configure/start/stop ----------

    Dictionary<string, object> Configure(Dictionary<string, object> prms)
    {
        ReplaySettings next;
        lock (settingsLock) next = settings.Clone();
        bool changed = false;

        if (prms.ContainsKey("fps") && prms["fps"] != null)
        {
            double v;
            if (!Param.TryNumber(prms["fps"], out v) || !(v == 15 || v == 30 || v == 60 || v == 120))
                throw new HostException("invalid fps");
            if (next.Fps != (int)v) { next.Fps = (int)v; changed = true; }
        }
        if (prms.ContainsKey("resolution") && prms["resolution"] != null)
        {
            double v;
            if (!Param.TryNumber(prms["resolution"], out v) || !(v == 480 || v == 720 || v == 1080))
                throw new HostException("invalid resolution");
            if (next.Resolution != (int)v) { next.Resolution = (int)v; changed = true; }
        }
        if (prms.ContainsKey("durationSec") && prms["durationSec"] != null)
        {
            double v;
            if (!Param.TryNumber(prms["durationSec"], out v) || !(v == 30 || v == 60 || v == 180 || v == 300))
                throw new HostException("invalid durationSec");
            if (next.DurationSec != (int)v) { next.DurationSec = (int)v; changed = true; }
        }
        if (prms.ContainsKey("outputDir") && prms["outputDir"] != null)
        {
            string s = prms["outputDir"] as string;
            if (s == null) throw new HostException("invalid outputDir");
            s = s.Trim();
            if (s.Length > 400) throw new HostException("invalid outputDir");
            next.OutputDir = s;
        }
        if (prms.ContainsKey("audioOutput") && prms["audioOutput"] != null)
        {
            string s = prms["audioOutput"] as string;
            if (s == null) throw new HostException("invalid audioOutput");
            s = s.Trim();
            if (s.Length == 0) s = "default";
            if (s.Length > 200) throw new HostException("invalid audioOutput");
            if (next.AudioOutput != s) { next.AudioOutput = s; changed = true; }
        }
        if (prms.ContainsKey("audioInput") && prms["audioInput"] != null)
        {
            string s = prms["audioInput"] as string;
            if (s == null) throw new HostException("invalid audioInput");
            s = s.Trim();
            if (s.Length == 0) s = "none";
            if (s.Length > 200) throw new HostException("invalid audioInput");
            if (next.AudioInput != s) { next.AudioInput = s; changed = true; }
        }
        if (prms.ContainsKey("gameVolume") && prms["gameVolume"] != null)
        {
            double v;
            if (!Param.TryNumber(prms["gameVolume"], out v)) throw new HostException("invalid gameVolume");
            int vol = (int)Math.Round(Math.Max(0, Math.Min(200, v)));
            next.GameVolume = vol;
        }
        if (prms.ContainsKey("micVolume") && prms["micVolume"] != null)
        {
            double v;
            if (!Param.TryNumber(prms["micVolume"], out v)) throw new HostException("invalid micVolume");
            int vol = (int)Math.Round(Math.Max(0, Math.Min(200, v)));
            next.MicVolume = vol;
        }
        if (prms.ContainsKey("captureMode") && prms["captureMode"] != null)
        {
            string s = prms["captureMode"] as string;
            if (s == null) throw new HostException("invalid captureMode");
            s = s.Trim().ToLowerInvariant();
            if (s != "window" && s != "screen") throw new HostException("invalid captureMode");
            if (next.CaptureMode != s) { next.CaptureMode = s; changed = true; }
        }
        if (prms.ContainsKey("hotkey") && prms["hotkey"] != null)
        {
            string s = prms["hotkey"] as string;
            if (s == null) throw new HostException("invalid hotkey");
            HotkeyDef hkDef = HotkeyDef.Parse(s);
            if (hkDef == null) throw new HostException("invalid hotkey");
            next.Hotkey = hkDef.Canonical;
        }
        if (prms.ContainsKey("recordWithoutAlbion") && prms["recordWithoutAlbion"] != null)
        {
            object raw = prms["recordWithoutAlbion"];
            if (!(raw is bool)) throw new HostException("invalid recordWithoutAlbion");
            bool flag = (bool)raw;
            if (next.RecordWithoutAlbion != flag) { next.RecordWithoutAlbion = flag; changed = true; }
        }
        if (prms.ContainsKey("autoStart") && prms["autoStart"] != null)
        {
            object raw = prms["autoStart"];
            if (!(raw is bool)) throw new HostException("invalid autoStart");
            // Accepted for protocol compatibility; the server decides when to call start.
            next.AutoStart = (bool)raw;
        }

        lock (settingsLock) settings = next;
        try { Directory.CreateDirectory(ResolveOutputDir()); } catch { }

        // live volume update on active mixer
        lock (sessionLock)
        {
            if (session != null && session.Mixer != null)
            {
                session.Mixer.GameVolume = next.GameVolume;
                session.Mixer.MicVolume = next.MicVolume;
            }
        }

        if (changed && running)
        {
            lock (sessionLock)
            {
                if (session != null) StopSessionLocked("settings changed");
                pendingSig = "";
                lock (stateLock)
                {
                    windowFound = false;
                    windowTitle = "";
                    status = "starting";
                    bufferReady = false;
                    bufferSeconds = 0;
                    lastError = "";
                }
            }
        }
        return StateSnapshot();
    }

    WindowInfo FindTarget()
    {
        string mode;
        bool allowScreenFallback;
        lock (settingsLock)
        {
            mode = settings.CaptureMode;
            allowScreenFallback = settings.RecordWithoutAlbion;
        }
        if (mode == "screen") return WindowFinder.FindScreen();
        WindowInfo win = WindowFinder.Find();
        if (win == null && allowScreenFallback) return WindowFinder.FindScreen();
        return win;
    }

    string CurrentCaptureMode()
    {
        lock (settingsLock) return settings.CaptureMode;
    }

    Dictionary<string, object> StartCapture()
    {
        captureDesired = true;
        nextRetryAt = 0;
        lock (stateLock)
        {
            running = true;
            status = "starting";
            lastError = "";
        }
        string mode = CurrentCaptureMode();
        WindowInfo win = FindTarget();
        lock (sessionLock)
        {
            if (win == null)
            {
                StopSessionLocked("no target");
                lock (stateLock)
                {
                    windowFound = false;
                    windowTitle = "";
                    status = "starting";
                    bufferReady = false;
                    bufferSeconds = 0;
                    lastError = mode == "screen" ? ScreenNotFoundMessage : NotFoundMessage;
                }
                return StateSnapshot();
            }
            if (session != null && session.ConfigKey != CaptureKey(win))
            {
                StopSessionLocked("restart");
            }
            if (session == null)
            {
                pendingSig = win.Signature;
                pendingSince = NowMs();
                StartSessionLocked(win);
            }
        }
        return StateSnapshot();
    }

    Dictionary<string, object> StopCapture()
    {
        captureDesired = false;
        lock (stateLock) status = "stopping";
        lock (sessionLock)
        {
            StopSessionLocked("stop");
        }
        lock (stateLock)
        {
            running = false;
            status = "idle";
            bufferReady = false;
            bufferSeconds = 0;
            windowFound = false;
            windowTitle = "";
            lastError = "";
        }
        return StateSnapshot();
    }

    static long NowMs()
    {
        return (long)(Stopwatch.GetTimestamp() * (1000.0 / Stopwatch.Frequency));
    }

    string CaptureKey(WindowInfo win)
    {
        ReplaySettings s;
        lock (settingsLock) s = settings.Clone();
        return win.Signature + "|" + s.CaptureMode + "|" + s.Fps + "|" + s.Resolution + "|" + s.AudioOutput + "|" + s.AudioInput + "|" + (s.RecordWithoutAlbion ? "1" : "0");
    }

    void StopSessionLocked(string reason)
    {
        CaptureSession s = session;
        session = null;
        if (s == null) return;
        Log.Write("stopping capture (" + reason + ")");
        try { if (s.Mixer != null) s.Mixer.Stop(); } catch { }
        try
        {
            if (s.Ffmpeg != null)
            {
                try { if (!s.Ffmpeg.HasExited) s.Ffmpeg.Kill(); } catch { }
                try { s.Ffmpeg.WaitForExit(2000); } catch { }
                try { s.Ffmpeg.Dispose(); } catch { }
            }
        }
        catch { }
        try { if (!string.IsNullOrEmpty(s.SegDir) && Directory.Exists(s.SegDir)) Directory.Delete(s.SegDir, true); } catch { }
        lock (stateLock)
        {
            bufferReady = false;
            bufferSeconds = 0;
        }
    }

    void StartSessionLocked(WindowInfo win)
    {
        if (!captureDesired) return;
        ReplaySettings s;
        lock (settingsLock) s = settings.Clone();

        string enc = FfmpegUtil.EnsureEncoder();
        if (string.IsNullOrEmpty(enc))
        {
            lock (stateLock)
            {
                windowFound = true;
                windowTitle = win.Title;
                status = "error";
                encoder = "";
                bufferReady = false;
                bufferSeconds = 0;
                lastError = "Не найден рабочий H.264 кодировщик (ffmpeg)";
            }
            nextRetryAt = NowMs() + 3000;
            return;
        }
        if (string.IsNullOrEmpty(FfmpegUtil.ExePath))
        {
            lock (stateLock)
            {
                windowFound = true;
                windowTitle = win.Title;
                status = "error";
                bufferReady = false;
                bufferSeconds = 0;
                lastError = "ffmpeg не найден";
            }
            nextRetryAt = NowMs() + 3000;
            return;
        }

        string segDir = Path.Combine(tempRoot, "sess-" + (++sessionCounter));
        try
        {
            if (Directory.Exists(segDir)) Directory.Delete(segDir, true);
            Directory.CreateDirectory(segDir);
        }
        catch (Exception ex)
        {
            lock (stateLock) { status = "error"; lastError = "Не удалось создать временную папку: " + ex.Message; }
            nextRetryAt = NowMs() + 3000;
            return;
        }

        AudioMixer mixer = new AudioMixer();
        mixer.GameVolume = s.GameVolume;
        mixer.MicVolume = s.MicVolume;
        string audioWarn = "";
        bool hasAudio = false;
        try { hasAudio = mixer.Open(s.AudioOutput, s.AudioInput, out audioWarn); }
        catch (Exception ex) { audioWarn = "Звук недоступен: " + ex.Message; hasAudio = false; }

        bool wantDda = !ddaDisabled && win.MonitorLeft == 0 && win.MonitorTop == 0 && win.MonitorIndex == 0;
        string envMode = Environment.GetEnvironmentVariable("AO_LIANA_REPLAY_CAPTURE");
        if (!string.IsNullOrEmpty(envMode) && envMode.Trim().ToLowerInvariant() == "gdi") wantDda = false;

        CaptureSession startedSession = null;
        string lastErr = "";
        bool[] modes = wantDda ? new bool[] { true, false } : new bool[] { false };
        foreach (bool useDda in modes)
        {
            Process proc;
            ProcessCollector collector;
            string errText;
            bool ok = TryStartCaptureProcess(win, s, enc, segDir, mixer, hasAudio, useDda, out proc, out collector, out errText);
            if (!ok)
            {
                lastErr = errText;
                Log.Write("capture start failed (" + (useDda ? "ddagrab" : "gdigrab") + "): " + FfmpegUtil.FirstLine(errText));
                if (useDda) ddaDisabled = true;
                continue;
            }
            CaptureSession cs = new CaptureSession();
            cs.Ffmpeg = proc;
            cs.Collector = collector;
            cs.Mixer = hasAudio ? mixer : null;
            cs.Window = win;
            cs.ConfigKey = CaptureKey(win);
            cs.SegDir = segDir;
            cs.Encoder = enc;
            cs.UseDda = useDda;
            cs.StartedUtc = DateTime.UtcNow;
            if (hasAudio)
            {
                try { mixer.Start(proc.StandardInput.BaseStream); }
                catch (Exception ex) { Log.Write("mixer start failed: " + ex.Message); }
            }
            else
            {
                try { proc.StandardInput.Close(); } catch { }
            }
            startedSession = cs;
            break;
        }

        if (startedSession == null)
        {
            try { mixer.Stop(); } catch { }
            try { if (Directory.Exists(segDir)) Directory.Delete(segDir, true); } catch { }
            lock (stateLock)
            {
                windowFound = true;
                windowTitle = win.Title;
                status = "error";
                bufferReady = false;
                bufferSeconds = 0;
                lastError = "Не удалось запустить захват: " + FfmpegUtil.FirstLine(lastErr);
            }
            nextRetryAt = NowMs() + 3000;
            return;
        }

        session = startedSession;
        pendingSig = win.Signature;
        pendingSince = NowMs();
        nextRetryAt = 0;
        lock (stateLock)
        {
            windowFound = true;
            windowTitle = win.Title;
            status = "running";
            encoder = enc;
            bufferReady = false;
            bufferSeconds = 0;
            lastError = audioWarn ?? "";
        }
        Log.Write("capture started: encoder=" + enc + " mode=" + (startedSession.UseDda ? "ddagrab" : "gdigrab") + " " +
            win.Width + "x" + win.Height + " -> " + s.Resolution + "p@" + s.Fps + " audio=" + (hasAudio ? "yes" : "no"));
    }

    bool TryStartCaptureProcess(WindowInfo win, ReplaySettings s, string enc, string segDir, AudioMixer mixer, bool hasAudio, bool useDda,
        out Process proc, out ProcessCollector collector, out string errText)
    {
        proc = null;
        collector = null;
        errText = "";
        string args = BuildCaptureArgs(win, s, enc, segDir, hasAudio, useDda);
        Log.Write("ffmpeg args: " + args);
        ProcessStartInfo psi = new ProcessStartInfo(FfmpegUtil.ExePath, args);
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.RedirectStandardInput = true;
        psi.RedirectStandardOutput = true;
        psi.RedirectStandardError = true;
        Process p = new Process();
        p.StartInfo = psi;
        ProcessCollector coll = new ProcessCollector();
        coll.Attach(p);
        try
        {
            p.Start();
        }
        catch (Exception ex)
        {
            errText = ex.Message;
            return false;
        }
        p.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e) { };
        try { p.BeginErrorReadLine(); } catch { }
        try { p.BeginOutputReadLine(); } catch { }
        if (!hasAudio) { try { p.StandardInput.Close(); } catch { } }
        Thread.Sleep(650);
        bool exited = false;
        try { exited = p.HasExited; } catch { exited = true; }
        if (exited)
        {
            try { p.WaitForExit(1500); } catch { }
            errText = coll.Tail(3);
            if (string.IsNullOrEmpty(errText)) errText = "ffmpeg exited";
            try { p.Dispose(); } catch { }
            return false;
        }
        collector = coll;
        proc = p;
        return true;
    }

    string BuildCaptureArgs(WindowInfo win, ReplaySettings s, string enc, string segDir, bool hasAudio, bool useDda)
    {
        StringBuilder sb = new StringBuilder();
        int outH = s.Resolution;
        int outW = (int)Math.Round(outH * 16.0 / 9.0);
        if (outW % 2 != 0) outW++;
        int bitrate = FfmpegUtil.BitrateFor(outH, s.Fps);

        sb.Append("-hide_banner -loglevel error -y ");
        int vidx = 0;
        if (hasAudio)
        {
            sb.Append("-f f32le -ar 48000 -ac 2 -i pipe:0 ");
            vidx = 1;
        }
        string vf;
        if (useDda)
        {
            sb.Append("-f lavfi -i ").Append(FfmpegUtil.Quote(
                "ddagrab=framerate=" + s.Fps + ":offset_x=" + win.X + ":offset_y=" + win.Y +
                ":video_size=" + win.Width + "x" + win.Height)).Append(" ");
            vf = "hwdownload,format=bgra,scale=" + outW + ":" + outH + ":force_original_aspect_ratio=decrease:flags=fast_bilinear," +
                 "pad=" + outW + ":" + outH + ":(ow-iw)/2:(oh-ih)/2:color=black,format=yuv420p";
        }
        else
        {
            sb.Append("-f gdigrab -framerate ").Append(s.Fps)
              .Append(" -offset_x ").Append(win.X)
              .Append(" -offset_y ").Append(win.Y)
              .Append(" -video_size ").Append(win.Width).Append("x").Append(win.Height)
              .Append(" -i desktop ");
            vf = "scale=" + outW + ":" + outH + ":force_original_aspect_ratio=decrease:flags=fast_bilinear:out_range=tv," +
                 "pad=" + outW + ":" + outH + ":(ow-iw)/2:(oh-ih)/2:color=black,format=yuv420p";
        }
        sb.Append("-map ").Append(vidx).Append(":v:0 ");
        if (hasAudio) sb.Append("-map 0:a:0 ");
        sb.Append("-vf ").Append(FfmpegUtil.Quote(vf)).Append(" ");
        sb.Append(FfmpegUtil.EncoderArgs(enc, bitrate, s.Fps, true)).Append(" ");
        if (hasAudio) sb.Append("-c:a aac -b:a 128k -ar 48000 -ac 2 ");
        sb.Append("-f segment -segment_time 1 -segment_start_number 0 -reset_timestamps 1 -segment_format mpegts ");
        sb.Append(FfmpegUtil.Quote(Path.Combine(segDir, "seg-%06d.ts")));
        return sb.ToString();
    }

    // ---------- monitor ----------

    void MonitorLoop()
    {
        while (!shutdownRequested)
        {
            try { MonitorTick(); }
            catch (Exception ex) { Log.Write("monitor error: " + ex.Message); }
            Thread.Sleep(250);
        }
    }

    void MonitorTick()
    {
        if (!captureDesired || shutdownRequested) return;
        string mode = CurrentCaptureMode();
        WindowInfo win = FindTarget();
        string noTargetMessage = mode == "screen" ? ScreenNotFoundMessage : NotFoundMessage;
        long now = NowMs();
        if (win == null)
        {
            lock (sessionLock)
            {
                if (session != null) StopSessionLocked("target lost");
                lock (stateLock)
                {
                    windowFound = false;
                    windowTitle = "";
                    status = "starting";
                    bufferReady = false;
                    bufferSeconds = 0;
                    if (string.IsNullOrEmpty(lastError) || lastError == NotFoundMessage || lastError == ScreenNotFoundMessage || lastError.StartsWith("Захват прерван"))
                        lastError = noTargetMessage;
                }
            }
            pendingSig = "";
            return;
        }

        bool started = false;
        lock (sessionLock)
        {
            if (session != null)
            {
                if (!session.IsAlive)
                {
                    string tail = session.Collector != null ? session.Collector.Tail(3) : "";
                    bool early = (DateTime.UtcNow - session.StartedUtc).TotalSeconds < 7;
                    bool wasDda = session.UseDda;
                    Log.Write("capture process exited: " + tail);
                    StopSessionLocked("ffmpeg exited");
                    if (early && wasDda) ddaDisabled = true;
                    nextRetryAt = NowMs() + 1200;
                    lock (stateLock)
                    {
                        windowFound = true;
                        windowTitle = win.Title;
                        status = "starting";
                        bufferReady = false;
                        bufferSeconds = 0;
                        lastError = "Захват прерван: " + FfmpegUtil.FirstLine(tail);
                    }
                    return;
                }
                if (session.ConfigKey != CaptureKey(win))
                {
                    StopSessionLocked("window or settings changed");
                    pendingSig = win.Signature;
                    pendingSince = now;
                    lock (stateLock)
                    {
                        windowFound = true;
                        windowTitle = win.Title;
                        status = "starting";
                        bufferReady = false;
                        bufferSeconds = 0;
                    }
                    return;
                }
                UpdateBufferStatsLocked(session);
                lock (stateLock)
                {
                    windowFound = true;
                    windowTitle = win.Title;
                    if (status != "running") status = "running";
                }
                return;
            }

            // no session yet; wait for a stable window geometry before starting
            if (win.Signature != pendingSig)
            {
                pendingSig = win.Signature;
                pendingSince = now;
            }
            lock (stateLock)
            {
                windowFound = true;
                windowTitle = win.Title;
                if (status != "error") status = "starting";
                if (lastError == NotFoundMessage || lastError == ScreenNotFoundMessage) lastError = "";
            }
            if (now < nextRetryAt) return;
            if (now - pendingSince < 250) return;
            StartSessionLocked(win);
            started = session != null;
        }
        if (started)
        {
            // start failure error state was set inside StartSessionLocked
        }
    }

    void UpdateBufferStatsLocked(CaptureSession s)
    {
        int durationSec;
        lock (settingsLock) durationSec = settings.DurationSec;
        int completed = 0;
        try
        {
            string[] files = Directory.GetFiles(s.SegDir, "seg-*.ts");
            List<int> indices = new List<int>(files.Length);
            foreach (string f in files)
            {
                string name = Path.GetFileName(f);
                // seg-000000.ts
                if (name.Length < 12) continue;
                int idx;
                if (int.TryParse(name.Substring(4, name.Length - 7), out idx)) indices.Add(idx);
            }
            if (indices.Count > 0)
            {
                indices.Sort();
                int maxIdx = indices[indices.Count - 1];
                completed = Math.Max(0, indices.Count - 1);
                int keepFrom = maxIdx - (durationSec + 3);
                foreach (int idx in indices)
                {
                    if (idx < keepFrom)
                    {
                        try { File.Delete(Path.Combine(s.SegDir, string.Format(CultureInfo.InvariantCulture, "seg-{0:000000}.ts", idx))); } catch { }
                    }
                }
            }
        }
        catch { }
        lock (stateLock)
        {
            bufferReady = completed >= 1 && s.IsAlive;
            bufferSeconds = Math.Min(durationSec, completed);
        }
    }

    List<string> CompletedSegments(string segDir)
    {
        List<string> result = new List<string>();
        List<int> indices = new List<int>();
        Dictionary<int, string> map = new Dictionary<int, string>();
        try
        {
            foreach (string f in Directory.GetFiles(segDir, "seg-*.ts"))
            {
                string name = Path.GetFileName(f);
                if (name.Length < 12) continue;
                int idx;
                if (!int.TryParse(name.Substring(4, name.Length - 7), out idx)) continue;
                indices.Add(idx);
                map[idx] = f;
            }
        }
        catch { }
        if (indices.Count < 2) return result;
        indices.Sort();
        indices.RemoveAt(indices.Count - 1); // exclude active segment
        foreach (int idx in indices) result.Add(map[idx]);
        return result;
    }

    // ---------- save ----------

    Dictionary<string, object> SaveClip(Dictionary<string, object> prms, bool fromHotkey)
    {
        if (!captureDesired) throw new HostException("replay is not running");
        double requested;
        lock (settingsLock) requested = settings.DurationSec;
        double overrideDur;
        if (Param.TryGetNumber(prms, "durationSec", out overrideDur))
        {
            if (overrideDur <= 0 || overrideDur > 86400000.0) throw new HostException("invalid duration");
            requested = overrideDur;
        }
        int maxDur;
        lock (settingsLock) maxDur = settings.DurationSec;
        int want = (int)Math.Round(Math.Min(requested, (double)maxDur));
        if (want < 1) want = 1;

        CaptureSession s;
        lock (sessionLock) s = session;
        if (s == null) throw new HostException("buffer is not ready (window not found)");
        if (!s.IsAlive) throw new HostException("replay capture is not running");
        List<string> completed = CompletedSegments(s.SegDir);
        if (completed.Count == 0) throw new HostException("buffer is not ready yet");

        int take = Math.Min(want, completed.Count);
        List<string> chosen = completed.GetRange(completed.Count - take, take);
        double targetSec = take;

        string dir = ResolveOutputDir();
        try { Directory.CreateDirectory(dir); } catch (Exception ex) { throw new HostException("cannot create output folder: " + ex.Message); }
        string baseId = "replay-" + DateTime.Now.ToString("yyyyMMdd-HHmmss", CultureInfo.InvariantCulture);
        string id = ClipStore.UniqueId(dir, baseId);
        string finalPath = Path.Combine(dir, id + ".mp4");
        string partPath = finalPath + ".part";
        string listPath = Path.Combine(tempRoot, "concat-" + Guid.NewGuid().ToString("N") + ".txt");

        try
        {
            WriteConcatList(listPath, chosen, true);
            StringBuilder args = new StringBuilder();
            args.Append("-hide_banner -loglevel error -nostdin -y -f concat -safe 0 -i ").Append(FfmpegUtil.Quote(listPath));
            args.Append(" -c copy -t ").Append(FfmpegUtil.Number(targetSec));
            args.Append(" -movflags +faststart -f mp4 ").Append(FfmpegUtil.Quote(partPath));
            string err;
            int code = FfmpegUtil.RunCapture(args.ToString(), 45000, out err);
            if (code != 0)
            {
                string tail = FfmpegUtil.FirstLine(err);
                throw new HostException("save failed" + (tail.Length > 0 ? ": " + tail : ""));
            }
            if (!File.Exists(partPath) || new FileInfo(partPath).Length < 512)
                throw new HostException("save failed: empty file");

            ClipMeta meta = FfmpegUtil.ProbeFile(partPath);
            if (meta.DurationMs <= 0)
            {
                int outH;
                int outFps;
                lock (settingsLock) { outH = settings.Resolution; outFps = settings.Fps; }
                meta.DurationMs = (long)Math.Round(targetSec * 1000.0);
                meta.Width = (int)Math.Round(outH * 16.0 / 9.0);
                meta.Height = outH;
                meta.Fps = outFps;
                meta.HasAudio = s.Mixer != null && s.Mixer.HasAny;
            }
            meta.Id = id;
            meta.FileName = id + ".mp4";
            meta.CreatedAt = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
            meta.SizeBytes = new FileInfo(partPath).Length;
            if (File.Exists(finalPath)) File.Delete(finalPath);
            File.Move(partPath, finalPath);
            ClipStore.WriteSidecar(dir, meta);

            lock (stateLock) { lastSaved = meta; }
            ReplayNotify.ClipSaved(meta.FileName);
            Dictionary<string, object> clipJson = meta.ToJson();
            Dictionary<string, object> ev = new Dictionary<string, object>();
            ev["clip"] = clipJson;
            Protocol.SendEvent("saved", ev);
            Dictionary<string, object> result = new Dictionary<string, object>();
            result["clip"] = clipJson;
            return result;
        }
        finally
        {
            try { if (File.Exists(listPath)) File.Delete(listPath); } catch { }
            try { if (File.Exists(partPath)) File.Delete(partPath); } catch { }
        }
    }

    static void WriteConcatList(string listPath, List<string> files, bool segmentDurations)
    {
        StringBuilder sb = new StringBuilder();
        foreach (string f in files)
        {
            string path = f.Replace('\\', '/').Replace("'", "'\\''");
            sb.Append("file '").Append(path).Append("'\n");
            // Ring segments are exactly one second long; explicit durations keep the copied MP4
            // on a constant frame grid instead of accumulating audio-tail drift per segment.
            if (segmentDurations) sb.Append("duration 1.0\n");
        }
        File.WriteAllText(listPath, sb.ToString(), new UTF8Encoding(false));
    }

    // ---------- clip listing / deletion ----------

    List<object> ListClips(Dictionary<string, object> prms)
    {
        List<object> clips = new List<object>();
        string dir = ResolveOutputDir(prms);
        if (!Directory.Exists(dir)) return clips;
        string[] files;
        try { files = Directory.GetFiles(dir, "*.mp4"); }
        catch { return clips; }
        Array.Sort(files, delegate(string a, string b)
        {
            try { return File.GetLastWriteTimeUtc(b).CompareTo(File.GetLastWriteTimeUtc(a)); }
            catch { return 0; }
        });
        foreach (string file in files)
        {
            try
            {
                string name = Path.GetFileName(file);
                if (!name.EndsWith(".mp4", StringComparison.OrdinalIgnoreCase)) continue;
                string id = name.Substring(0, name.Length - 4);
                if (!ClipStore.IsSafeId(id)) continue;
                FileInfo fi = new FileInfo(file);
                if (!fi.Exists || fi.Length <= 0) continue;
                ClipMeta meta = ClipStore.LoadClipMeta(dir, id, fi);
                clips.Add(meta.ToJson());
            }
            catch { }
        }
        return clips;
    }

    Dictionary<string, object> DeleteClip(Dictionary<string, object> prms)
    {
        string id = Param.GetString(prms, "id", "");
        if (!ClipStore.IsSafeId(id)) throw new HostException("invalid id");
        string dir = ResolveOutputDir(prms);
        string path = ClipStore.ClipPath(dir, id);
        if (!File.Exists(path)) throw new HostException("clip not found: " + id);
        try { File.Delete(path); }
        catch (Exception ex) { throw new HostException("clip is busy: " + ex.Message); }
        try
        {
            string sidecar = ClipStore.SidecarPath(dir, id);
            if (File.Exists(sidecar)) File.Delete(sidecar);
        }
        catch { }
        return new Dictionary<string, object>();
    }

    // ---------- trim / merge ----------

    Dictionary<string, object> TrimClip(Dictionary<string, object> prms)
    {
        string id = Param.GetString(prms, "id", "");
        if (!ClipStore.IsSafeId(id)) throw new HostException("invalid id");
        string dir = ResolveOutputDir(prms);
        ClipMeta original = ClipStore.RequireClip(dir, id);
        double startSec, endSec;
        if (!Param.TryGetNumber(prms, "startSec", out startSec) || !Param.TryGetNumber(prms, "endSec", out endSec))
            throw new HostException("invalid range: startSec and endSec required");
        if (double.IsNaN(startSec) || double.IsNaN(endSec) || startSec < 0 || endSec <= startSec)
            throw new HostException("invalid range: startSec must be >= 0 and endSec > startSec");
        double durationSec = original.DurationMs > 0 ? original.DurationMs / 1000.0 : 0;
        if (durationSec <= 0) throw new HostException("invalid clip: unknown duration");
        if (startSec >= durationSec - 0.02) throw new HostException("invalid range: startSec exceeds clip duration");
        if (endSec > durationSec) endSec = durationSec;
        if (endSec - startSec < 0.05) throw new HostException("invalid range: selected range is too short");
        bool muteAudio = Param.GetBool(prms, "muteAudio", false);
        bool hasAudio = original.HasAudio && !muteAudio;

        List<float[]> cuts = new List<float[]>();
        if (hasAudio && prms.ContainsKey("audioCuts") && prms["audioCuts"] != null)
        {
            IEnumerable rawCuts = prms["audioCuts"] as IEnumerable;
            List<object> list = rawCuts as List<object>;
            if (rawCuts != null && list == null)
            {
                list = new List<object>();
                foreach (object o in rawCuts) list.Add(o);
            }
            if (list != null)
            {
                if (list.Count > 500) throw new HostException("invalid audioCuts: too many");
                foreach (object item in list)
                {
                    Dictionary<string, object> cut = item as Dictionary<string, object>;
                    if (cut == null) throw new HostException("invalid audioCuts");
                    double a, b;
                    if (!Param.TryGetNumber(cut, "startSec", out a) || !Param.TryGetNumber(cut, "endSec", out b))
                        throw new HostException("invalid audioCuts");
                    if (a < 0 || b <= a) throw new HostException("invalid audioCuts");
                    double a2 = Math.Max(0.0, a - startSec);
                    double b2 = Math.Min(endSec - startSec, b - startSec);
                    if (b2 > a2 + 0.01) cuts.Add(new float[] { (float)a2, (float)b2 });
                }
            }
        }

        string enc = FfmpegUtil.EnsureEncoder();
        if (string.IsNullOrEmpty(enc)) throw new HostException("no working H.264 encoder");
        if (string.IsNullOrEmpty(FfmpegUtil.ExePath)) throw new HostException("ffmpeg not found");

        string nameBase = ClipStore.SanitizeBase(Param.GetString(prms, "name", ""));
        if (string.IsNullOrEmpty(nameBase))
        {
            string srcBase = id;
            if (srcBase.Length > 90) srcBase = srcBase.Substring(0, 90);
            nameBase = srcBase + "-trim-" + DateTime.Now.ToString("HHmmss", CultureInfo.InvariantCulture);
        }
        string outId = ClipStore.UniqueId(dir, nameBase);
        string finalPath = Path.Combine(dir, outId + ".mp4");
        string partPath = finalPath + ".part";
        double clipDur = endSec - startSec;
        int fps = original.Fps > 0 ? original.Fps : 60;
        int bitrate = FfmpegUtil.BitrateFor(original.Height > 0 ? original.Height : 720, fps);

        StringBuilder args = new StringBuilder();
        args.Append("-hide_banner -loglevel error -nostdin -y ");
        args.Append("-ss ").Append(FfmpegUtil.Number(startSec));
        args.Append(" -i ").Append(FfmpegUtil.Quote(ClipStore.ClipPath(dir, id)));
        args.Append(" -t ").Append(FfmpegUtil.Number(clipDur));
        args.Append(" -map 0:v:0 ");
        if (hasAudio)
        {
            args.Append("-map 0:a:0 ");
            if (cuts.Count > 0)
            {
                List<string> parts = new List<string>();
                foreach (float[] cut in cuts)
                {
                    parts.Add("between(t," + FfmpegUtil.Number(cut[0]) + "," + FfmpegUtil.Number(cut[1]) + ")");
                }
                string filter = "volume=0:enable='" + string.Join("+", parts.ToArray()) + "'";
                args.Append("-af ").Append(FfmpegUtil.Quote(filter)).Append(" ");
            }
            args.Append("-c:a aac -b:a 160k -ar 48000 -ac 2 ");
        }
        else
        {
            args.Append("-an ");
        }
        args.Append(FfmpegUtil.EncoderArgs(enc, bitrate, fps, true)).Append(" ");
        args.Append("-movflags +faststart -f mp4 ").Append(FfmpegUtil.Quote(partPath));

        try
        {
            string err;
            int code = FfmpegUtil.RunCapture(args.ToString(), 110000, out err);
            if (code != 0)
            {
                string tail = FfmpegUtil.FirstLine(err);
                throw new HostException("trim failed" + (tail.Length > 0 ? ": " + tail : ""));
            }
            if (!File.Exists(partPath) || new FileInfo(partPath).Length < 512) throw new HostException("trim failed: empty file");
            ClipMeta meta = FfmpegUtil.ProbeFile(partPath);
            if (meta.DurationMs <= 0)
            {
                meta.DurationMs = (long)Math.Round(clipDur * 1000.0);
                meta.Width = original.Width;
                meta.Height = original.Height;
                meta.Fps = fps;
                meta.HasAudio = hasAudio;
            }
            meta.Id = outId;
            meta.FileName = outId + ".mp4";
            meta.CreatedAt = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
            meta.SizeBytes = new FileInfo(partPath).Length;
            if (File.Exists(finalPath)) File.Delete(finalPath);
            File.Move(partPath, finalPath);
            ClipStore.WriteSidecar(dir, meta);
            Dictionary<string, object> result = new Dictionary<string, object>();
            result["clip"] = meta.ToJson();
            return result;
        }
        finally
        {
            try { if (File.Exists(partPath)) File.Delete(partPath); } catch { }
        }
    }

    Dictionary<string, object> MergeClips(Dictionary<string, object> prms)
    {
        List<object> rawIds = prms.ContainsKey("ids") ? prms["ids"] as List<object> : null;
        if (rawIds == null || rawIds.Count == 0) throw new HostException("invalid ids");
        if (rawIds.Count > 60) throw new HostException("invalid ids: too many clips");
        string dir = ResolveOutputDir(prms);
        List<string> ids = new List<string>();
        List<ClipMeta> metas = new List<ClipMeta>();
        foreach (object o in rawIds)
        {
            string id = o as string;
            if (!ClipStore.IsSafeId(id)) throw new HostException("invalid id");
            ClipMeta meta = ClipStore.RequireClip(dir, id);
            ids.Add(id);
            metas.Add(meta);
        }

        string enc = FfmpegUtil.EnsureEncoder();
        if (string.IsNullOrEmpty(enc)) throw new HostException("no working H.264 encoder");
        if (string.IsNullOrEmpty(FfmpegUtil.ExePath)) throw new HostException("ffmpeg not found");

        string nameBase = ClipStore.SanitizeBase(Param.GetString(prms, "name", ""));
        if (string.IsNullOrEmpty(nameBase))
        {
            string srcBase = ids[0];
            if (srcBase.Length > 80) srcBase = srcBase.Substring(0, 80);
            nameBase = srcBase + "-merge-" + DateTime.Now.ToString("HHmmss", CultureInfo.InvariantCulture);
        }
        string outId = ClipStore.UniqueId(dir, nameBase);
        string finalPath = Path.Combine(dir, outId + ".mp4");
        string partPath = finalPath + ".part";
        string listPath = Path.Combine(tempRoot, "merge-" + Guid.NewGuid().ToString("N") + ".txt");

        double totalDur = 0;
        foreach (ClipMeta m in metas) totalDur += Math.Max(0.1, m.DurationMs / 1000.0);
        int timeoutMs = (int)Math.Min(165000.0, 40000.0 + totalDur * 1200.0);

        bool anyAudio = false;
        bool allAudio = true;
        foreach (ClipMeta m in metas)
        {
            if (m.HasAudio) anyAudio = true;
            else allAudio = false;
        }
        bool sameParams = true;
        ClipMeta first = metas[0];
        foreach (ClipMeta m in metas)
        {
            if (m.Width != first.Width || m.Height != first.Height || Math.Abs(m.Fps - first.Fps) > 0.6)
            {
                sameParams = false;
                break;
            }
        }
        if (sameParams && (allAudio || !anyAudio))
        {
            // Stream-copy concat only works reliably when all files share the same video timebase;
            // mixing TS-derived saves (90k) with re-encoded clips (15360) corrupts timestamps.
            double tbn0 = FfmpegUtil.VideoTbn(ClipStore.ClipPath(dir, ids[0]));
            if (tbn0 <= 0) sameParams = false;
            for (int i = 1; i < ids.Count && sameParams; i++)
            {
                double tbn = FfmpegUtil.VideoTbn(ClipStore.ClipPath(dir, ids[i]));
                if (Math.Abs(tbn - tbn0) > 0.5) sameParams = false;
            }
        }

        try
        {
            bool done = false;
            string lastErr = "";
            if (sameParams && (allAudio || !anyAudio))
            {
                List<string> files = new List<string>();
                foreach (string id in ids) files.Add(ClipStore.ClipPath(dir, id));
                WriteConcatList(listPath, files, false);
                StringBuilder copyArgs = new StringBuilder();
                copyArgs.Append("-hide_banner -loglevel error -nostdin -y -f concat -safe 0 -i ").Append(FfmpegUtil.Quote(listPath));
                copyArgs.Append(" -c copy -movflags +faststart -f mp4 ").Append(FfmpegUtil.Quote(partPath));
                string err;
                int code = FfmpegUtil.RunCapture(copyArgs.ToString(), timeoutMs, out err);
                if (code == 0 && File.Exists(partPath) && new FileInfo(partPath).Length >= 512)
                {
                    ClipMeta probe = FfmpegUtil.ProbeFile(partPath);
                    if (probe.DurationMs > 0 && probe.Width > 0) done = true;
                }
                else
                {
                    lastErr = FfmpegUtil.FirstLine(err);
                    Log.Write("merge copy failed, falling back to re-encode: " + lastErr);
                }
                if (!done)
                {
                    try { if (File.Exists(partPath)) File.Delete(partPath); } catch { }
                }
            }

            if (!done)
            {
                int outW = first.Width > 0 ? first.Width : 1280;
                int outH = first.Height > 0 ? first.Height : 720;
                if (outW % 2 != 0) outW++;
                if (outH % 2 != 0) outH++;
                int outFps = first.Fps > 0 ? first.Fps : 60;
                int bitrate = FfmpegUtil.BitrateFor(outH, outFps);

                StringBuilder args = new StringBuilder();
                args.Append("-hide_banner -loglevel error -nostdin -y ");
                foreach (string id in ids)
                {
                    args.Append("-i ").Append(FfmpegUtil.Quote(ClipStore.ClipPath(dir, id))).Append(" ");
                }
                StringBuilder fc = new StringBuilder();
                for (int i = 0; i < ids.Count; i++)
                {
                    ClipMeta m = metas[i];
                    fc.Append("[").Append(i).Append(":v:0]scale=").Append(outW).Append(":").Append(outH)
                      .Append(":force_original_aspect_ratio=decrease:flags=fast_bilinear,")
                      .Append("pad=").Append(outW).Append(":").Append(outH).Append(":(ow-iw)/2:(oh-ih)/2:color=black,")
                      .Append("fps=").Append(outFps).Append(",setsar=1,format=yuv420p[v").Append(i).Append("];");
                    if (anyAudio)
                    {
                        if (m.HasAudio)
                        {
                            fc.Append("[").Append(i).Append(":a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=PTS-STARTPTS[a").Append(i).Append("];");
                        }
                        else
                        {
                            double dur = Math.Max(0.1, m.DurationMs / 1000.0);
                            fc.Append("anullsrc=r=48000:cl=stereo,atrim=duration=").Append(FfmpegUtil.Number(dur))
                              .Append(",asetpts=PTS-STARTPTS[a").Append(i).Append("];");
                        }
                    }
                }
                for (int i = 0; i < ids.Count; i++)
                {
                    fc.Append("[v").Append(i).Append("]");
                    if (anyAudio) fc.Append("[a").Append(i).Append("]");
                }
                if (anyAudio) fc.Append("concat=n=").Append(ids.Count).Append(":v=1:a=1[vout][aout]");
                else fc.Append("concat=n=").Append(ids.Count).Append(":v=1:a=0[vout]");

                args.Append("-filter_complex ").Append(FfmpegUtil.Quote(fc.ToString())).Append(" ");
                args.Append("-map [vout] ");
                if (anyAudio) args.Append("-map [aout] -c:a aac -b:a 160k -ar 48000 -ac 2 ");
                args.Append(FfmpegUtil.EncoderArgs(enc, bitrate, outFps, false)).Append(" ");
                args.Append("-movflags +faststart -f mp4 ").Append(FfmpegUtil.Quote(partPath));
                string err;
                int code = FfmpegUtil.RunCapture(args.ToString(), timeoutMs, out err);
                if (code != 0)
                {
                    string tail = FfmpegUtil.FirstLine(err);
                    throw new HostException("merge failed" + (tail.Length > 0 ? ": " + tail : ""));
                }
                if (!File.Exists(partPath) || new FileInfo(partPath).Length < 512) throw new HostException("merge failed: empty file");
            }

            ClipMeta meta = FfmpegUtil.ProbeFile(partPath);
            if (meta.DurationMs <= 0)
            {
                meta.DurationMs = (long)Math.Round(totalDur * 1000.0);
                meta.Width = first.Width;
                meta.Height = first.Height;
                meta.Fps = first.Fps;
                meta.HasAudio = anyAudio;
            }
            meta.Id = outId;
            meta.FileName = outId + ".mp4";
            meta.CreatedAt = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
            meta.SizeBytes = new FileInfo(partPath).Length;
            if (File.Exists(finalPath)) File.Delete(finalPath);
            File.Move(partPath, finalPath);
            ClipStore.WriteSidecar(dir, meta);
            Dictionary<string, object> result = new Dictionary<string, object>();
            result["clip"] = meta.ToJson();
            return result;
        }
        finally
        {
            try { if (File.Exists(listPath)) File.Delete(listPath); } catch { }
            try { if (File.Exists(partPath)) File.Delete(partPath); } catch { }
        }
    }

    // ---------- folders ----------

    Dictionary<string, object> ChooseFolder(Dictionary<string, object> prms)
    {
        string current = Param.GetString(prms, "current", "");
        if (string.IsNullOrEmpty(current)) current = ResolveOutputDir();
        string selected = "";
        bool cancelled = true;
        Thread t = new Thread(delegate()
        {
            try
            {
                using (FolderBrowserDialog dlg = new FolderBrowserDialog())
                {
                    dlg.Description = "Папка сохранения откатов AO Liana";
                    dlg.ShowNewFolderButton = true;
                    try { if (!string.IsNullOrEmpty(current) && Directory.Exists(current)) dlg.SelectedPath = current; } catch { }
                    if (dlg.ShowDialog() == DialogResult.OK && !string.IsNullOrEmpty(dlg.SelectedPath))
                    {
                        selected = dlg.SelectedPath;
                        cancelled = false;
                    }
                }
            }
            catch (Exception ex) { Log.Write("chooseFolder failed: " + ex.Message); }
        });
        t.SetApartmentState(ApartmentState.STA);
        t.IsBackground = true;
        t.Start();
        t.Join();
        Dictionary<string, object> result = new Dictionary<string, object>();
        if (cancelled || string.IsNullOrEmpty(selected)) result["cancelled"] = true;
        else result["path"] = selected;
        return result;
    }

    Dictionary<string, object> OpenFolder(Dictionary<string, object> prms)
    {
        string target = Param.GetString(prms, "path", "");
        if (string.IsNullOrEmpty(target) || target.Trim().Length == 0) target = ResolveOutputDir();
        target = target.Trim();
        try
        {
            if (!Directory.Exists(target)) Directory.CreateDirectory(target);
        }
        catch (Exception ex) { throw new HostException("cannot create folder: " + ex.Message); }
        try
        {
            ProcessStartInfo psi = new ProcessStartInfo("explorer.exe", FfmpegUtil.Quote(target));
            psi.UseShellExecute = false;
            Process.Start(psi);
        }
        catch (Exception ex) { throw new HostException("cannot open folder: " + ex.Message); }
        return new Dictionary<string, object>();
    }

    // ---------- hotkey ----------

    static bool AnyKeyDown(params int[] vks)
    {
        for (int i = 0; i < vks.Length; i++)
        {
            if (WindowFinder.IsKeyDown(vks[i])) return true;
        }
        return false;
    }

    static bool IsHotkeyDown(HotkeyDef def)
    {
        if (def == null) return false;
        if (!WindowFinder.IsKeyDown(def.Vk)) return false;
        if (def.Ctrl && !AnyKeyDown(0x11, 0xA2, 0xA3)) return false;
        if (def.Alt && !AnyKeyDown(0x12, 0xA4, 0xA5)) return false;
        if (def.Shift && !AnyKeyDown(0x10, 0xA0, 0xA1)) return false;
        return true;
    }

    void HotkeyLoop()
    {
        while (!shutdownRequested)
        {
            try
            {
                string hk;
                lock (settingsLock) hk = settings.Hotkey;
                HotkeyDef def = HotkeyDef.Parse(hk) ?? HotkeyDef.Parse("F10");
                string sig = def.Signature;
                if (sig != hotkeyPrevSig)
                {
                    // Hotkey changed: initialize with current key state so held keys do not trigger a save.
                    hotkeyPrevSig = sig;
                    hotkeyPrevDown = IsHotkeyDown(def);
                }
                bool down = IsHotkeyDown(def);
                if (down && !hotkeyPrevDown)
                {
                    bool want = captureDesired;
                    if (want)
                    {
                        captureQueue.Enqueue(delegate
                        {
                            try
                            {
                                SaveClip(new Dictionary<string, object>(), true);
                            }
                            catch (Exception ex)
                            {
                                Log.Write("hotkey save failed: " + ex.Message);
                                lock (stateLock)
                                {
                                    if (!string.IsNullOrEmpty(ex.Message)) lastError = "Не удалось сохранить откат: " + ex.Message;
                                }
                            }
                        });
                    }
                }
                hotkeyPrevDown = down;
            }
            catch (Exception ex) { Log.Write("hotkey loop error: " + ex.Message); }
            Thread.Sleep(35);
        }
    }

    // ---------- shutdown ----------

    void Shutdown(int exitCode)
    {
        if (shutdownRequested && shutdownDone) return;
        shutdownDone = true;
        shutdownRequested = true;
        captureDesired = false;
        try
        {
            lock (sessionLock) { StopSessionLocked("shutdown"); }
        }
        catch { }
        try { FfmpegUtil.KillAllActive(); } catch { }
        try { if (captureQueue != null) captureQueue.Stop(); } catch { }
        try { if (montageQueue != null) montageQueue.Stop(); } catch { }
        try
        {
            if (!string.IsNullOrEmpty(tempRoot) && Directory.Exists(tempRoot)) Directory.Delete(tempRoot, true);
        }
        catch { }
        if (exitCode >= 0) Environment.Exit(exitCode);
    }

    volatile bool shutdownDone;
}
