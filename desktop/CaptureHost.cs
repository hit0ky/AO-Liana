using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32;

// Passive capture helper for AO Liana.
// Backends: Npcap (wpcap.dll) and WinDivert (WinDivert.dll, same WFP layer as zapret).
// Modes:
//   CaptureHost.exe --list
//     stdout: {"ok":true,"adapters":[{index,name,description,flags,ipv4[],up,running,wireless}],"error":"","backend":"npcap"}
//   CaptureHost.exe --capture <adapter name or index>
//     stderr: JSON status lines {"event":"ready",...,"backend":"npcap"} / {"event":"error","code":"...","message":"..."}
//     stdout: binary records per UDP datagram:
//       [uint32 BE recordLength][int64 BE timestampMs UTC][uint16 BE srcPort][uint16 BE dstPort][udp payload]
//       where recordLength = 12 + payload length.
//   CaptureHost.exe --windivert-probe
//     stdout: JSON describing WinDivert availability (no admin rights needed).
//   CaptureHost.exe --capture-windivert <port> <token> [winDivertDir]
//     Connects to the local loopback TCP port, authenticates with the token and streams
//     capture records/frames. Elevates itself via UAC when not running as administrator.
// Capture is read-only and local: only Albion Online UDP ports are captured and no data is sent anywhere.
// The process exits when stdin closes or receives "stop" on stdin.
class CaptureHost
{
    const string AlbionUdpFilter = "udp and (port 4535 or port 5055 or port 5056 or port 5057 or port 5058)";
    const string AlbionUdpFilterWinDivert = "udp and ((udp.SrcPort == 4535 or udp.DstPort == 4535) or (udp.SrcPort >= 5055 and udp.SrcPort <= 5058) or (udp.DstPort >= 5055 and udp.DstPort <= 5058))";
    const int WindivertLayerNetwork = 0;
    // Highest user priority: WinDivert hands packets to higher priority handles first, so our
    // sniff-only handle sees original packets before zapret's handle (default priority 0) and
    // does not receive the fake packets winws2 injects back at priority 0.
    const short WindivertPriority = 30000;
    const ulong WindivertFlagSniff = 0x0001;
    const ulong WindivertFlagRecvOnly = 0x0004;
    const int WindivertShutdownBoth = 3;
    static readonly IntPtr InvalidHandleValue = new IntPtr(-1);
    [StructLayout(LayoutKind.Sequential)]
    struct timeval { public int tv_sec; public int tv_usec; }

    [StructLayout(LayoutKind.Sequential)]
    struct pcap_pkthdr { public timeval ts; public int caplen; public int len; }

    [StructLayout(LayoutKind.Sequential)]
    struct bpf_program { public int bf_len; public IntPtr bf_insns; }

    [StructLayout(LayoutKind.Sequential)]
    struct pcap_if
    {
        public IntPtr next;
        public IntPtr name;
        public IntPtr description;
        public IntPtr addresses;
        public uint flags;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct pcap_addr
    {
        public IntPtr next;
        public IntPtr addr;
        public IntPtr netmask;
        public IntPtr broadaddr;
        public IntPtr dstaddr;
    }

    class AdapterEntry
    {
        public string Name = "";
        public string Description = "";
        public uint Flags;
        public bool Loopback;
        public bool Up;
        public bool Running;
        public bool Wireless;
        public bool DefaultRoute;
        public int Index;
    }

    class ProbeResult
    {
        public bool Ok;
        public string Code = "";
        public string Message = "";
        public string Adapter = "";
        public int LinkType;
        public int Checked;
    }

    [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool SetDllDirectory(string lpPathName);

    [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr LoadLibrary(string lpFileName);

    [DllImport("iphlpapi.dll")]
    static extern uint GetIpForwardTable(IntPtr pIpForwardTable, ref uint pdwSize, bool bOrder);

    [DllImport("wpcap.dll", CallingConvention = CallingConvention.Cdecl)]
    static extern int pcap_findalldevs(out IntPtr alldevs, StringBuilder errbuf);

    [DllImport("wpcap.dll", CallingConvention = CallingConvention.Cdecl, CharSet = CharSet.Ansi)]
    static extern IntPtr pcap_open_live(string device, int snaplen, int promisc, int to_ms, StringBuilder errbuf);

    [DllImport("wpcap.dll", CallingConvention = CallingConvention.Cdecl, CharSet = CharSet.Ansi)]
    static extern int pcap_datalink(IntPtr p);

    [DllImport("wpcap.dll", CallingConvention = CallingConvention.Cdecl, CharSet = CharSet.Ansi)]
    static extern int pcap_compile(IntPtr p, ref bpf_program fp, string str, int optimize, uint netmask);

    [DllImport("wpcap.dll", CallingConvention = CallingConvention.Cdecl)]
    static extern int pcap_setfilter(IntPtr p, ref bpf_program fp);

    [DllImport("wpcap.dll", CallingConvention = CallingConvention.Cdecl)]
    static extern void pcap_freecode(ref bpf_program fp);

    [DllImport("wpcap.dll", CallingConvention = CallingConvention.Cdecl)]
    static extern int pcap_setbuff(IntPtr p, int dim);

    [DllImport("wpcap.dll", CallingConvention = CallingConvention.Cdecl)]
    static extern int pcap_next_ex(IntPtr p, out IntPtr pkt_header, out IntPtr pkt_data);

    [DllImport("wpcap.dll", CallingConvention = CallingConvention.Cdecl)]
    static extern void pcap_close(IntPtr p);

    [DllImport("wpcap.dll", CallingConvention = CallingConvention.Cdecl)]
    static extern void pcap_freealldevs(IntPtr alldevs);

    static Stream stdoutStream;
    static Stream stderrStream;
    static readonly object stdoutLock = new object();
    static readonly DateTime UnixEpoch = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc);
    static readonly object stderrLock = new object();
    static volatile bool stopRequested = false;

    [DllImport("kernel32", CharSet = CharSet.Ansi, SetLastError = true)]
    static extern IntPtr GetProcAddress(IntPtr hModule, string procName);

    [DllImport("kernel32", SetLastError = true)]
    static extern uint GetLastError();

    [DllImport("kernel32", SetLastError = true)]
    static extern uint WaitForSingleObject(IntPtr hHandle, uint dwMilliseconds);

    [DllImport("kernel32", SetLastError = true)]
    static extern bool GetExitCodeProcess(IntPtr hProcess, out uint lpExitCode);

    [DllImport("kernel32", SetLastError = true)]
    static extern bool CloseHandle(IntPtr hObject);

    [DllImport("kernel32", SetLastError = true)]
    static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, int dwProcessId);

    [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool QueryFullProcessImageNameW(IntPtr hProcess, int dwFlags, StringBuilder lpExeName, ref int lpdwSize);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct SHELLEXECUTEINFO
    {
        public int cbSize;
        public uint fMask;
        public IntPtr hwnd;
        public string lpVerb;
        public string lpFile;
        public string lpParameters;
        public string lpDirectory;
        public int nShow;
        public IntPtr hInstApp;
        public IntPtr lpIDList;
        public string lpClass;
        public IntPtr hkeyClass;
        public uint dwHotKey;
        public IntPtr hIcon;
        public IntPtr hProcess;
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool ShellExecuteExW(ref SHELLEXECUTEINFO lpExecInfo);

    [UnmanagedFunctionPointer(CallingConvention.Cdecl, CharSet = CharSet.Ansi, SetLastError = true)]
    delegate IntPtr WinDivertOpenFn(string filter, int layer, short priority, ulong flags);

    [UnmanagedFunctionPointer(CallingConvention.Cdecl, SetLastError = true)]
    delegate bool WinDivertRecvFn(IntPtr handle, byte[] packet, uint packetLen, out uint recvLen, byte[] addr);

    [UnmanagedFunctionPointer(CallingConvention.Cdecl, SetLastError = true)]
    delegate bool WinDivertShutdownFn(IntPtr handle, int how);

    [UnmanagedFunctionPointer(CallingConvention.Cdecl, SetLastError = true)]
    delegate bool WinDivertCloseFn(IntPtr handle);

    [UnmanagedFunctionPointer(CallingConvention.Cdecl, SetLastError = true)]
    delegate bool WinDivertSetParamFn(IntPtr handle, int param, ulong value);

    static Action<string> jsonLineSink = null;
    static IntPtr windivertModule = IntPtr.Zero;
    static WinDivertOpenFn wdOpen = null;
    static WinDivertRecvFn wdRecv = null;
    static WinDivertShutdownFn wdShutdown = null;
    static WinDivertCloseFn wdClose = null;
    static WinDivertSetParamFn wdSetParam = null;
    static bool windivertLoadTried = false;
    static string windivertLoadError = "";
    static string windivertDir = "";
    static IntPtr wdHandle = IntPtr.Zero;

    [StructLayout(LayoutKind.Sequential)]
    struct MIB_IPFORWARDROW
    {
        public uint dwForwardDest;
        public uint dwForwardMask;
        public uint dwForwardPolicy;
        public uint dwForwardNextHop;
        public uint dwForwardIfIndex;
        public uint dwForwardType;
        public uint dwForwardProto;
        public uint dwForwardAge;
        public uint dwForwardNextHopAS;
        public uint dwForwardMetric1;
        public uint dwForwardMetric2;
        public uint dwForwardMetric3;
        public uint dwForwardMetric4;
        public uint dwForwardMetric5;
    }

    static bool npcapLoadTried = false;
    static string npcapLoadError = "";
    static bool defaultRouteResolved = false;
    static string defaultRouteId = "";

    // Npcap installs wpcap.dll into System32\Npcap unless WinPcap-compatible mode is enabled;
    // preload it from there so DllImport("wpcap.dll") resolves for both install modes.
    static void PrepareNpcap()
    {
        if (npcapLoadTried) return;
        npcapLoadTried = true;
        string win = Environment.GetEnvironmentVariable("SystemRoot");
        if (string.IsNullOrEmpty(win)) win = Path.Combine(Path.GetPathRoot(Environment.SystemDirectory) ?? "C:\\", "Windows");
        List<string> dirs = new List<string>();
        string envDir = Environment.GetEnvironmentVariable("AO_LIANA_NPCAP_DIR");
        if (!string.IsNullOrEmpty(envDir)) dirs.Add(envDir);
        dirs.Add(Path.Combine(Path.Combine(win, "System32"), "Npcap"));
        string pf = Environment.GetEnvironmentVariable("ProgramFiles");
        if (!string.IsNullOrEmpty(pf)) dirs.Add(Path.Combine(pf, "Npcap"));
        dirs.Add(Path.Combine(win, "System32"));
        bool badArch = false;
        foreach (string dir in dirs)
        {
            try
            {
                string dll = Path.Combine(dir, "wpcap.dll");
                if (!File.Exists(dll)) continue;
                string packet = Path.Combine(dir, "Packet.dll");
                if (File.Exists(packet))
                {
                    IntPtr ph = LoadLibrary(packet);
                    if (ph == IntPtr.Zero && Marshal.GetLastWin32Error() == 193) badArch = true;
                }
                IntPtr h = LoadLibrary(dll);
                if (h != IntPtr.Zero)
                {
                    try { SetDllDirectory(dir); } catch { }
                    return;
                }
                if (Marshal.GetLastWin32Error() == 193) badArch = true;
            }
            catch { }
        }
        if (badArch) npcapLoadError = "npcap_bad_arch";
    }

    static bool GetBestDefaultRouteIndex(out uint bestIndex, out uint bestMetric)
    {
        bestIndex = 0;
        bestMetric = uint.MaxValue;
        uint size = 0;
        GetIpForwardTable(IntPtr.Zero, ref size, false);
        if (size == 0) return false;
        IntPtr buffer = Marshal.AllocHGlobal((int)size);
        try
        {
            if (GetIpForwardTable(buffer, ref size, false) != 0) return false;
            uint count = (uint)Marshal.ReadInt32(buffer);
            int rowSize = Marshal.SizeOf(typeof(MIB_IPFORWARDROW));
            for (int i = 0; i < count && i < 4096; i++)
            {
                IntPtr rowPtr = new IntPtr(buffer.ToInt64() + 4 + (long)i * rowSize);
                MIB_IPFORWARDROW row = (MIB_IPFORWARDROW)Marshal.PtrToStructure(rowPtr, typeof(MIB_IPFORWARDROW));
                if (row.dwForwardDest != 0 || row.dwForwardMask != 0) continue;
                if (row.dwForwardType == 2) continue;
                uint metric = row.dwForwardMetric1;
                if (row.dwForwardIfIndex == 0 || metric >= bestMetric) continue;
                bestMetric = metric;
                bestIndex = row.dwForwardIfIndex;
            }
            return bestIndex != 0;
        }
        catch { return false; }
        finally { Marshal.FreeHGlobal(buffer); }
    }

    static string DefaultRouteAdapterId()
    {
        if (defaultRouteResolved) return defaultRouteId;
        defaultRouteResolved = true;
        try
        {
            uint index, metric;
            if (!GetBestDefaultRouteIndex(out index, out metric)) return defaultRouteId;
            foreach (NetworkInterface nic in NetworkInterface.GetAllNetworkInterfaces())
            {
                try
                {
                    IPv4InterfaceProperties props = nic.GetIPProperties().GetIPv4Properties();
                    if (props != null && (uint)props.Index == index)
                    {
                        defaultRouteId = nic.Id ?? "";
                        break;
                    }
                }
                catch { }
            }
        }
        catch { }
        return defaultRouteId;
    }

    static string JsonEscape(string value)
    {
        if (value == null) return "";
        StringBuilder sb = new StringBuilder(value.Length + 8);
        for (int i = 0; i < value.Length; i++)
        {
            char c = value[i];
            switch (c)
            {
                case '\\': sb.Append("\\\\"); break;
                case '"': sb.Append("\\\""); break;
                case '\n': sb.Append("\\n"); break;
                case '\r': sb.Append("\\r"); break;
                case '\t': sb.Append("\\t"); break;
                default:
                    if (c < 0x20 || c > 0x7e) sb.Append("\\u").Append(((int)c).ToString("x4"));
                    else sb.Append(c);
                    break;
            }
        }
        return sb.ToString();
    }

    static Stream OutStream()
    {
        if (stdoutStream == null) stdoutStream = Console.OpenStandardOutput();
        return stdoutStream;
    }

    static Stream ErrStream()
    {
        if (stderrStream == null) stderrStream = Console.OpenStandardError();
        return stderrStream;
    }

    static void WriteAll(Stream stream, byte[] bytes, int count)
    {
        lock (stdoutLock)
        {
            Stream s = stream == null ? OutStream() : stream;
            s.Write(bytes, 0, count);
            s.Flush();
        }
    }

    static void WriteRecord(Stream stream, byte[] buffer, int count)
    {
        lock (stdoutLock)
        {
            Stream s = stream == null ? OutStream() : stream;
            s.Write(buffer, 0, count);
            s.Flush();
        }
    }

    class BufferedRecordStream : Stream
    {
        readonly Stream inner;
        readonly byte[] buffer = new byte[131072];
        int length;
        public BufferedRecordStream(Stream inner) { this.inner = inner; }
        public override bool CanRead { get { return false; } }
        public override bool CanSeek { get { return false; } }
        public override bool CanWrite { get { return true; } }
        public override long Length { get { throw new NotSupportedException(); } }
        public override long Position { get { throw new NotSupportedException(); } set { throw new NotSupportedException(); } }
        public override void Flush() { }
        void Drain()
        {
            if (length <= 0) return;
            inner.Write(buffer, 0, length);
            length = 0;
        }
        public void FlushNow()
        {
            lock (stdoutLock)
            {
                Drain();
                inner.Flush();
            }
        }
        public override int Read(byte[] data, int offset, int count) { throw new NotSupportedException(); }
        public override long Seek(long offset, SeekOrigin origin) { throw new NotSupportedException(); }
        public override void SetLength(long value) { throw new NotSupportedException(); }
        public override void Write(byte[] data, int offset, int count)
        {
            if (count <= 0) return;
            if (count >= buffer.Length)
            {
                Drain();
                inner.Write(data, offset, count);
                return;
            }
            if (length + count > buffer.Length) Drain();
            Buffer.BlockCopy(data, offset, buffer, length, count);
            length += count;
        }
    }

    static void WriteStdoutJson(string json)
    {
        byte[] bytes = Encoding.UTF8.GetBytes(json + "\n");
        WriteAll(OutStream(), bytes, bytes.Length);
    }

    static void StatusLine(string json)
    {
        try
        {
            Action<string> sink = jsonLineSink;
            if (sink != null) { sink(json); return; }
            byte[] bytes = Encoding.UTF8.GetBytes(json + "\n");
            lock (stderrLock)
            {
                Stream s = ErrStream();
                s.Write(bytes, 0, bytes.Length);
                s.Flush();
            }
        }
        catch { }
    }

    static void ErrorLine(string code, string message)
    {
        StatusLine("{\"event\":\"error\",\"code\":\"" + JsonEscape(code) + "\",\"message\":\"" + JsonEscape(message) + "\"}");
    }

    static string PtrToString(IntPtr ptr)
    {
        return ptr == IntPtr.Zero ? "" : (Marshal.PtrToStringAnsi(ptr) ?? "");
    }

    static string SockaddrIPv4(IntPtr sockaddr)
    {
        if (sockaddr == IntPtr.Zero) return null;
        byte[] bytes = new byte[8];
        Marshal.Copy(sockaddr, bytes, 0, 8);
        int family = bytes[0] | (bytes[1] << 8);
        if (family != 2) return null;
        return bytes[4] + "." + bytes[5] + "." + bytes[6] + "." + bytes[7];
    }

    static string BuildAdapterJson(IntPtr device, int index)
    {
        pcap_if d = (pcap_if)Marshal.PtrToStructure(device, typeof(pcap_if));
        StringBuilder ipv4 = new StringBuilder();
        IntPtr addrPtr = d.addresses;
        int guard = 0;
        while (addrPtr != IntPtr.Zero && guard++ < 64)
        {
            pcap_addr a = (pcap_addr)Marshal.PtrToStructure(addrPtr, typeof(pcap_addr));
            string ip = SockaddrIPv4(a.addr);
            if (!string.IsNullOrEmpty(ip))
            {
                if (ipv4.Length > 0) ipv4.Append(",");
                ipv4.Append("\"").Append(JsonEscape(ip)).Append("\"");
            }
            addrPtr = a.next;
        }
        bool loopback = (d.flags & 0x1) != 0;
        bool up = (d.flags & 0x2) != 0;
        bool running = (d.flags & 0x4) != 0;
        bool wireless = (d.flags & 0x8) != 0;
        string description = PtrToString(d.description);
        if (description.Length == 0) description = PtrToString(d.name);
        StringBuilder sb = new StringBuilder();
        sb.Append("{");
        sb.Append("\"index\":").Append(index).Append(",");
        sb.Append("\"name\":\"").Append(JsonEscape(PtrToString(d.name))).Append("\",");
        sb.Append("\"description\":\"").Append(JsonEscape(description)).Append("\",");
        sb.Append("\"flags\":").Append(d.flags).Append(",");
        sb.Append("\"ipv4\":[").Append(ipv4.ToString()).Append("],");
        sb.Append("\"loopback\":").Append(loopback ? "true" : "false").Append(",");
        sb.Append("\"up\":").Append(up ? "true" : "false").Append(",");
        sb.Append("\"running\":").Append(running ? "true" : "false").Append(",");
        string routeId = DefaultRouteAdapterId();
        bool defaultRoute = routeId.Length > 0 && PtrToString(d.name).IndexOf(routeId, StringComparison.OrdinalIgnoreCase) >= 0;
        sb.Append("\"wireless\":").Append(wireless ? "true" : "false").Append(",");
        sb.Append("\"defaultRoute\":").Append(defaultRoute ? "true" : "false");
        sb.Append("}");
        return sb.ToString();
    }

    static AdapterEntry ReadAdapterEntry(IntPtr device, int index)
    {
        pcap_if d = (pcap_if)Marshal.PtrToStructure(device, typeof(pcap_if));
        AdapterEntry a = new AdapterEntry();
        a.Index = index;
        a.Name = PtrToString(d.name);
        a.Description = PtrToString(d.description);
        if (a.Description.Length == 0) a.Description = a.Name;
        a.Flags = d.flags;
        a.Loopback = (d.flags & 0x1) != 0;
        a.Up = (d.flags & 0x2) != 0;
        a.Running = (d.flags & 0x4) != 0;
        a.Wireless = (d.flags & 0x8) != 0;
        string routeId = DefaultRouteAdapterId();
        a.DefaultRoute = routeId.Length > 0 && a.Name.IndexOf(routeId, StringComparison.OrdinalIgnoreCase) >= 0;
        return a;
    }

    static bool TextHasAny(string text, params string[] needles)
    {
        for (int i = 0; i < needles.Length; i++)
        {
            if (text.IndexOf(needles[i], StringComparison.OrdinalIgnoreCase) >= 0) return true;
        }
        return false;
    }

    static int ProbeScore(AdapterEntry a)
    {
        if (a.Loopback || !a.Up || !a.Running) return int.MinValue;
        string text = (a.Description ?? "") + " " + (a.Name ?? "");
        int score = 0;
        if (a.DefaultRoute) score += 200;
        if (a.Wireless) score += 30;
        if (TextHasAny(text, "wi-fi", "wifi", "wireless", "wlan")) score += 20;
        if (TextHasAny(text, "ethernet", "gbe", "realtek", "pcie")) score += 10;
        if (TextHasAny(text, "wan miniport")) score -= 200;
        if (TextHasAny(text, "bluetooth", "wi-fi direct", "wifi direct")) score -= 150;
        if (TextHasAny(text, "virtual", "vpn", "tap", "tun", "hyper-v", "vmware", "virtualbox", "radmin", "wintun", "loopback", "warp", "windivert", "zapret", "goodbye dpi", "byedpi", "gearup", "gunet")) score -= 40;
        return score;
    }

    static string ClassifyProbeOpenError(string error)
    {
        string text = error ?? "";
        if (TextHasAny(text, "access is denied", "0x80070005", "access denied", "permission denied", "not permitted"))
            return "npcap_access_denied";
        if (TextHasAny(text, "npf driver", "driver isn't running", "driver is not running", "not running", "service", "rpc", "1058", "1068", "1717", "not started", "cannot find the file specified"))
            return "npcap_driver_not_running";
        return "npcap_open_failed";
    }

    static int ProbePriority(string code)
    {
        if (code == "npcap_access_denied") return 5;
        if (code == "npcap_driver_not_running") return 4;
        if (code == "npcap_filter_failed") return 3;
        if (code == "npcap_unsupported_adapter") return 2;
        if (code == "npcap_open_failed") return 1;
        return 0;
    }

    static string ProbeJson(ProbeResult probe)
    {
        StringBuilder sb = new StringBuilder();
        sb.Append("{\"ok\":").Append(probe.Ok ? "true" : "false");
        sb.Append(",\"checked\":").Append(probe.Checked);
        if (probe.Code.Length > 0) sb.Append(",\"code\":\"").Append(JsonEscape(probe.Code)).Append("\"");
        if (probe.Adapter.Length > 0) sb.Append(",\"adapter\":\"").Append(JsonEscape(probe.Adapter)).Append("\"");
        if (probe.Ok) sb.Append(",\"linktype\":").Append(probe.LinkType);
        sb.Append("}");
        return sb.ToString();
    }

    static ProbeResult ProbeNpcap(List<AdapterEntry> entries)
    {
        ProbeResult result = new ProbeResult();
        List<AdapterEntry> candidates = new List<AdapterEntry>();
        for (int i = 0; i < entries.Count; i++)
        {
            AdapterEntry a = entries[i];
            if (!a.Loopback && a.Up && a.Running) candidates.Add(a);
        }
        if (candidates.Count == 0)
        {
            result.Code = "npcap_no_adapters";
            result.Message = "No active network adapters found for capture";
            return result;
        }
        candidates.Sort(delegate(AdapterEntry left, AdapterEntry right)
        {
            return ProbeScore(right).CompareTo(ProbeScore(left));
        });
        int bestPriority = -1;
        string bestMessage = "";
        string bestAdapter = "";
        for (int i = 0; i < candidates.Count; i++)
        {
            AdapterEntry a = candidates[i];
            result.Checked++;
            StringBuilder errbuf = new StringBuilder(256);
            IntPtr handle = pcap_open_live(a.Name, 65536, 0, 100, errbuf);
            if (handle == IntPtr.Zero)
            {
                string openError = errbuf.ToString();
                if (openError.Length == 0) openError = "Could not open adapter";
                string code = ClassifyProbeOpenError(openError);
                if (ProbePriority(code) > bestPriority)
                {
                    bestPriority = ProbePriority(code);
                    result.Code = code;
                    bestMessage = openError;
                    bestAdapter = a.Description;
                }
                continue;
            }
            try
            {
                try { pcap_setbuff(handle, 16 * 1024 * 1024); } catch { }
                int linkType = pcap_datalink(handle);
                if (!IsSupportedLinkType(linkType))
                {
                    string code = "npcap_unsupported_adapter";
                    if (ProbePriority(code) > bestPriority)
                    {
                        bestPriority = ProbePriority(code);
                        result.Code = code;
                        bestMessage = "Unsupported link type " + linkType + " on " + a.Description;
                        bestAdapter = a.Description;
                    }
                    continue;
                }
                bpf_program fp = new bpf_program();
                bool compiled = pcap_compile(handle, ref fp, AlbionUdpFilter, 1, 0xffffffff) == 0;
                bool filterOk = true;
                if (compiled)
                {
                    if (linkType == 1)
                    {
                        if (pcap_setfilter(handle, ref fp) != 0) filterOk = false;
                    }
                    else
                    {
                        try { pcap_setfilter(handle, ref fp); } catch { }
                    }
                    try { pcap_freecode(ref fp); } catch { }
                }
                else if (linkType == 1)
                {
                    filterOk = false;
                }
                if (!filterOk)
                {
                    string code = "npcap_filter_failed";
                    if (ProbePriority(code) > bestPriority)
                    {
                        bestPriority = ProbePriority(code);
                        result.Code = code;
                        bestMessage = "Could not apply capture filter on " + a.Description;
                        bestAdapter = a.Description;
                    }
                    continue;
                }
                result.Ok = true;
                result.Code = "";
                result.Message = "";
                result.Adapter = a.Description;
                result.LinkType = linkType;
                return result;
            }
            finally
            {
                try { pcap_close(handle); } catch { }
            }
        }
        result.Code = string.IsNullOrEmpty(result.Code) ? "npcap_open_failed" : result.Code;
        result.Message = bestMessage.Length > 0 ? bestMessage : "Could not open any capture adapter";
        result.Adapter = bestAdapter;
        return result;
    }

    static string NpcapStatus(out string message)
    {
        message = "";
        if (Environment.GetEnvironmentVariable("AO_LIANA_CAPTURE_DISABLE_NPCAP") == "1")
        {
            message = "Npcap is not installed";
            return "npcap_missing";
        }
        PrepareNpcap();
        if (npcapLoadError.Length > 0)
        {
            message = "Npcap library architecture mismatch";
            return npcapLoadError;
        }
        try
        {
            IntPtr alldevs;
            StringBuilder errbuf = new StringBuilder(256);
            if (pcap_findalldevs(out alldevs, errbuf) != 0)
            {
                message = errbuf.ToString();
                if (message.Length == 0) message = "Npcap is unavailable";
                return "npcap_unavailable";
            }
            pcap_freealldevs(alldevs);
            return "";
        }
        catch (DllNotFoundException)
        {
            message = "Npcap is not installed";
            return "npcap_missing";
        }
        catch (BadImageFormatException)
        {
            message = "Npcap library architecture mismatch";
            return "npcap_bad_arch";
        }
        catch (EntryPointNotFoundException)
        {
            message = "Npcap library is incompatible";
            return "npcap_missing";
        }
    }

    static int ListNpcapAdapters()
    {
        IntPtr alldevs;
        StringBuilder errbuf = new StringBuilder(256);
        if (pcap_findalldevs(out alldevs, errbuf) != 0)
        {
            string message = errbuf.ToString();
            if (message.Length == 0) message = "Npcap is unavailable";
            WriteStdoutJson("{\"ok\":false,\"adapters\":[],\"error\":\"npcap_unavailable\",\"message\":\"" + JsonEscape(message) + "\",\"probe\":{\"ok\":false,\"code\":\"npcap_unavailable\",\"checked\":0}}");
            return 2;
        }
        List<string> items = new List<string>();
        List<AdapterEntry> entries = new List<AdapterEntry>();
        int index = 0;
        try
        {
            for (IntPtr p = alldevs; p != IntPtr.Zero; p = Marshal.ReadIntPtr(p))
            {
                items.Add(BuildAdapterJson(p, index));
                entries.Add(ReadAdapterEntry(p, index));
                index++;
            }
        }
        finally
        {
            pcap_freealldevs(alldevs);
        }
        ProbeResult probe = ProbeNpcap(entries);
        string adapterJson = "[" + string.Join(",", items.ToArray()) + "]";
        if (!probe.Ok)
        {
            WriteStdoutJson("{\"ok\":false,\"adapters\":" + adapterJson + ",\"error\":\"" + JsonEscape(probe.Code) +
                "\",\"message\":\"" + JsonEscape(probe.Message) + "\",\"backend\":\"npcap\",\"probe\":" + ProbeJson(probe) + "}");
            return 2;
        }
        WriteStdoutJson("{\"ok\":true,\"adapters\":" + adapterJson + ",\"error\":\"\",\"backend\":\"npcap\",\"probe\":" + ProbeJson(probe) + "}");
        return 0;
    }

    static int ListAdapters()
    {
        string message;
        string code = NpcapStatus(out message);
        if (code.Length > 0)
        {
            WriteStdoutJson("{\"ok\":false,\"adapters\":[],\"error\":\"" + code + "\",\"message\":\"" + JsonEscape(message) +
                "\",\"probe\":{\"ok\":false,\"code\":\"" + JsonEscape(code) + "\",\"checked\":0}}");
            return 2;
        }
        return ListNpcapAdapters();
    }

    static void StdinWatcher()
    {
        try
        {
            while (true)
            {
                string line = Console.In.ReadLine();
                if (line == null || line.Trim() == "stop") { stopRequested = true; return; }
            }
        }
        catch { stopRequested = true; }
    }

    static bool IsAlbionPort(int port)
    {
        return port == 4535 || (port >= 5055 && port <= 5058);
    }

    static bool IsSupportedLinkType(int linkType)
    {
        return linkType == 1 || linkType == 0 || linkType == 108 ||
            linkType == 12 || linkType == 14 || linkType == 101 || linkType == 228 || linkType == 229;
    }

    // Returns the offset of the IPv4/IPv6 header for Ethernet, raw IP and TUN/loopback pseudo-headers.
    static bool TryGetNetworkPayload(byte[] data, int caplen, int linkType, out int off, out int version)
    {
        off = 0;
        version = 0;
        if (linkType == 1)
        {
            if (caplen < 14) return false;
            int pos = 12;
            int ether = (data[pos] << 8) | data[pos + 1];
            pos += 2;
            int tags = 0;
            while ((ether == 0x8100 || ether == 0x88a8 || ether == 0x9100) && tags++ < 3)
            {
                if (caplen < pos + 4) return false;
                ether = (data[pos + 2] << 8) | data[pos + 3];
                pos += 4;
            }
            if (ether == 0x0800) { off = pos; version = 4; return true; }
            if (ether == 0x86DD) { off = pos; version = 6; return true; }
            return false;
        }
        if (linkType == 0 || linkType == 108)
        {
            if (caplen < 5) return false;
            off = 4;
        }
        else if (linkType == 12 || linkType == 14 || linkType == 101 || linkType == 228 || linkType == 229)
        {
            if (caplen < 1) return false;
            off = 0;
        }
        else return false;
        int nibble = data[off] >> 4;
        if (nibble == 4) { version = 4; return true; }
        if (nibble == 6) { version = 6; return true; }
        return false;
    }

    // zapret/Flowseal game filter injects fixed fake UDP payloads (ACTIVE_GAME_UDP.bin, 1250 bytes).
    // They carry no Photon data, so skip them to keep packet counters meaningful.
    static bool IsZapretFakeUdp(byte[] data, int poff, int plen)
    {
        if (plen != 1250) return false;
        if (poff + 16 > data.Length) return false;
        return data[poff] == 0xc8 && data[poff + 1] == 0x00 && data[poff + 2] == 0x00 && data[poff + 3] == 0x00 &&
            data[poff + 4] == 0x01 && data[poff + 5] == 0x08 && data[poff + 6] == 0xce && data[poff + 7] == 0xbd &&
            data[poff + 8] == 0x73 && data[poff + 9] == 0x26 && data[poff + 10] == 0x90 && data[poff + 11] == 0xd1 &&
            data[poff + 12] == 0x5f && data[poff + 13] == 0x0a && data[poff + 14] == 0x00 && data[poff + 15] == 0x00;
    }

    static void WriteUdpRecord(byte[] data, int limit, int u, long ms, byte[] udp, Stream stdout, ref long packets)
    {
        if (limit < u + 8) return;
        int sp = (data[u] << 8) | data[u + 1];
        int dp = (data[u + 2] << 8) | data[u + 3];
        if (!IsAlbionPort(sp) && !IsAlbionPort(dp)) return;
        int ulen = (data[u + 4] << 8) | data[u + 5];
        if (ulen < 8) return;
        int plen = ulen - 8;
        if (plen <= 0) return;
        int poff = u + 8;
        if (poff + plen > limit) plen = limit - poff;
        if (plen <= 0 || plen > 65535) return;
        if (IsZapretFakeUdp(data, poff, plen)) return;

        int recLen = 12 + plen;
        udp[0] = (byte)(recLen >> 24);
        udp[1] = (byte)(recLen >> 16);
        udp[2] = (byte)(recLen >> 8);
        udp[3] = (byte)recLen;
        udp[4] = (byte)(ms >> 56);
        udp[5] = (byte)(ms >> 48);
        udp[6] = (byte)(ms >> 40);
        udp[7] = (byte)(ms >> 32);
        udp[8] = (byte)(ms >> 24);
        udp[9] = (byte)(ms >> 16);
        udp[10] = (byte)(ms >> 8);
        udp[11] = (byte)ms;
        udp[12] = (byte)(sp >> 8);
        udp[13] = (byte)sp;
        udp[14] = (byte)(dp >> 8);
        udp[15] = (byte)dp;
        Buffer.BlockCopy(data, poff, udp, 16, plen);
        WriteRecord(stdout, udp, 4 + recLen);
        packets++;
    }

    class IpFragAssembly
    {
        public byte[] Data;
        public bool[] Have;
        public int Total;
        public int Received;
        public long FirstMs;
        public int Tick;
    }

    static readonly Dictionary<string, IpFragAssembly> ipFragments = new Dictionary<string, IpFragAssembly>();
    const int IpFragMaxAssemblies = 64;
    const int IpFragTimeoutMs = 5000;

    static string FragKey(byte[] data, int off, int srcOff, int srcLen, int idOff, int idLen)
    {
        StringBuilder sb = new StringBuilder(srcLen * 2 + idLen * 2 + 4);
        sb.Append(srcLen == 16 ? "6:" : "4:");
        for (int i = 0; i < srcLen; i++) sb.Append(data[srcOff + i].ToString("x2"));
        sb.Append(':');
        for (int i = 0; i < idLen; i++) sb.Append(data[idOff + i].ToString("x2"));
        return sb.ToString();
    }

    static void CleanupIpFragments()
    {
        if (ipFragments.Count == 0) return;
        int now = Environment.TickCount;
        List<string> stale = null;
        foreach (KeyValuePair<string, IpFragAssembly> kv in ipFragments)
        {
            int age = unchecked(now - kv.Value.Tick);
            if (age > IpFragTimeoutMs || age < -2000)
            {
                if (stale == null) stale = new List<string>();
                stale.Add(kv.Key);
            }
        }
        if (stale != null)
        {
            for (int i = 0; i < stale.Count; i++) ipFragments.Remove(stale[i]);
        }
    }

    // Reassemble fragmented UDP datagrams (large Photon packets) for both Npcap and WinDivert.
    static void HandleIpFragment(string key, bool firstFragment, int offsetBytes, byte[] data, int poff, int plen, long ms, byte[] udp, Stream stdout, ref long packets)
    {
        if (plen <= 0) return;
        CleanupIpFragments();
        IpFragAssembly asm = null;
        if (firstFragment)
        {
            if (plen < 8) return;
            int ulen = (data[poff + 4] << 8) | data[poff + 5];
            if (ulen < 8) return;
            if (!ipFragments.TryGetValue(key, out asm) || asm.Total != ulen)
            {
                if (ipFragments.Count >= IpFragMaxAssemblies) ipFragments.Clear();
                asm = new IpFragAssembly();
                asm.Data = new byte[ulen];
                asm.Have = new bool[ulen];
                asm.Total = ulen;
                asm.FirstMs = ms;
                asm.Tick = Environment.TickCount;
                ipFragments[key] = asm;
            }
            offsetBytes = 0;
        }
        else
        {
            if (!ipFragments.TryGetValue(key, out asm)) return;
        }
        if (offsetBytes < 0 || offsetBytes >= asm.Total) return;
        int copy = Math.Min(plen, asm.Total - offsetBytes);
        for (int i = 0; i < copy; i++)
        {
            int dst = offsetBytes + i;
            if (asm.Have[dst]) continue;
            asm.Have[dst] = true;
            asm.Data[dst] = data[poff + i];
            asm.Received++;
        }
        if (asm.Received >= asm.Total)
        {
            ipFragments.Remove(key);
            WriteUdpRecord(asm.Data, asm.Total, 0, asm.FirstMs, udp, stdout, ref packets);
        }
    }

    static void EmitIpv4Udp(byte[] data, int caplen, int off, long ms, byte[] udp, Stream stdout, ref long packets)
    {
        if (caplen < off + 20) return;
        if ((data[off] >> 4) != 4) return;
        int ihl = (data[off] & 0x0f) * 4;
        if (ihl < 20 || caplen < off + ihl) return;
        if (data[off + 9] != 17) return;
        int fragField = (data[off + 6] << 8) | data[off + 7];
        int totalLen = (data[off + 2] << 8) | data[off + 3];
        int limit = caplen;
        if (totalLen >= ihl && off + totalLen < limit) limit = off + totalLen;
        if ((fragField & 0x3fff) != 0)
        {
            int fragOffset = (fragField & 0x1fff) * 8;
            string key = FragKey(data, off, off + 12, 8, off + 4, 2);
            HandleIpFragment(key, fragOffset == 0, fragOffset, data, off + ihl, limit - (off + ihl), ms, udp, stdout, ref packets);
            return;
        }
        WriteUdpRecord(data, limit, off + ihl, ms, udp, stdout, ref packets);
    }

    static void EmitIpv6Udp(byte[] data, int caplen, int off, long ms, byte[] udp, Stream stdout, ref long packets)
    {
        if (caplen < off + 40) return;
        if ((data[off] >> 4) != 6) return;
        int payloadLen = (data[off + 4] << 8) | data[off + 5];
        int limit = caplen;
        if (payloadLen > 0 && off + 40 + payloadLen < limit) limit = off + 40 + payloadLen;
        int next = data[off + 6];
        int pos = off + 40;
        int hops = 0;
        while (hops++ < 8)
        {
            if (next == 17) break;
            if (next == 0 || next == 43 || next == 60)
            {
                if (limit < pos + 8) return;
                int hdrLen = (data[pos + 1] + 1) * 8;
                if (hdrLen < 8 || limit < pos + hdrLen) return;
                next = data[pos];
                pos += hdrLen;
            }
            else if (next == 51)
            {
                if (limit < pos + 8) return;
                int hdrLen = (data[pos + 1] + 2) * 4;
                if (hdrLen < 8 || limit < pos + hdrLen) return;
                next = data[pos];
                pos += hdrLen;
            }
            else if (next == 44)
            {
                if (limit < pos + 8) return;
                int fragNext = data[pos];
                int fragField = (data[pos + 2] << 8) | data[pos + 3];
                int fragOffset = fragField & 0xfff8;
                bool fragMore = (fragField & 0x0001) != 0;
                if (fragOffset != 0 || fragMore)
                {
                    if (fragNext != 17) return;
                    string key = FragKey(data, off, off + 8, 32, pos + 4, 4);
                    HandleIpFragment(key, fragOffset == 0, fragOffset, data, pos + 8, limit - (pos + 8), ms, udp, stdout, ref packets);
                    return;
                }
                next = fragNext;
                pos += 8;
            }
            else return;
        }
        if (next != 17) return;
        WriteUdpRecord(data, limit, pos, ms, udp, stdout, ref packets);
    }

    static void EmitIpPacket(byte[] data, int caplen, int off, int version, long ms, byte[] udp, Stream stdout, ref long packets)
    {
        if (version == 4) EmitIpv4Udp(data, caplen, off, ms, udp, stdout, ref packets);
        else if (version == 6) EmitIpv6Udp(data, caplen, off, ms, udp, stdout, ref packets);
    }

    static int RunNpcapCapture(string target, string filter)
    {
        IntPtr alldevs;
        StringBuilder errbuf = new StringBuilder(256);
        if (pcap_findalldevs(out alldevs, errbuf) != 0)
        {
            string message = errbuf.ToString();
            if (message.Length == 0) message = "Npcap is unavailable";
            ErrorLine("npcap_unavailable", message);
            return 3;
        }
        string chosen = null;
        string chosenDescription = target;
        int index = 0;
        try
        {
            for (IntPtr p = alldevs; p != IntPtr.Zero; p = Marshal.ReadIntPtr(p))
            {
                pcap_if d = (pcap_if)Marshal.PtrToStructure(p, typeof(pcap_if));
                string name = PtrToString(d.name);
                string description = PtrToString(d.description);
                if (name == target || description == target || index.ToString() == target)
                {
                    chosen = name;
                    if (description.Length > 0) chosenDescription = description;
                    break;
                }
                index++;
            }
        }
        finally
        {
            pcap_freealldevs(alldevs);
        }
        if (chosen == null)
        {
            ErrorLine("adapter_not_found", "Capture adapter was not found");
            return 4;
        }

        IntPtr handle = pcap_open_live(chosen, 65536, 0, 100, errbuf);
        if (handle == IntPtr.Zero)
        {
            string openError = errbuf.ToString();
            if (openError.IndexOf("Access is denied", StringComparison.OrdinalIgnoreCase) >= 0 ||
                openError.IndexOf("0x80070005", StringComparison.OrdinalIgnoreCase) >= 0 ||
                openError.IndexOf("access denied", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                ErrorLine("open_denied", openError);
            }
            else
            {
                ErrorLine("open_failed", openError);
            }
            return 5;
        }
        try { pcap_setbuff(handle, 16 * 1024 * 1024); } catch { }
        int linkType = pcap_datalink(handle);
        if (!IsSupportedLinkType(linkType))
        {
            pcap_close(handle);
            ErrorLine("unsupported_linktype", "Unsupported link type " + linkType + " on " + chosenDescription);
            return 6;
        }
        // Ethernet uses the kernel BPF filter for performance. TUN/raw/loopback links
        // use the same filter when Npcap can compile it and always enforce the Albion
        // ports in user space, because some VPN drivers reject Ethernet-oriented filters.
        bpf_program fp = new bpf_program();
        bool filterCompiled = pcap_compile(handle, ref fp, filter, 1, 0xffffffff) == 0;
        if (linkType == 1)
        {
            if (!filterCompiled)
            {
                pcap_close(handle);
                ErrorLine("filter_failed", "Could not compile capture filter");
                return 7;
            }
            if (pcap_setfilter(handle, ref fp) != 0)
            {
                pcap_close(handle);
                ErrorLine("filter_failed", "Could not apply capture filter");
                return 8;
            }
            try { pcap_freecode(ref fp); } catch { }
        }
        else if (filterCompiled)
        {
            try { pcap_setfilter(handle, ref fp); } catch { }
            try { pcap_freecode(ref fp); } catch { }
        }

        Thread watcher = new Thread(StdinWatcher);
        watcher.IsBackground = true;
        watcher.Start();

        StatusLine("{\"event\":\"ready\",\"adapter\":\"" + JsonEscape(chosenDescription) + "\",\"linktype\":" + linkType + ",\"backend\":\"npcap\"}");

        BufferedRecordStream buffered = new BufferedRecordStream(OutStream());
        Stream stdout = buffered;
        ManualResetEvent flushStop = new ManualResetEvent(false);
        Thread flusher = new Thread(delegate()
        {
            while (!flushStop.WaitOne(30))
            {
                try { buffered.FlushNow(); } catch { }
            }
        });
        flusher.IsBackground = true;
        flusher.Start();
        byte[] udp = new byte[65536 + 16];
        byte[] packetData = new byte[65536];
        long packets = 0;
        try
        {
            while (!stopRequested)
            {
                IntPtr ph, pd;
                int r = pcap_next_ex(handle, out ph, out pd);
                if (r == 0) continue;
                if (r < 0) break;
                pcap_pkthdr hdr = (pcap_pkthdr)Marshal.PtrToStructure(ph, typeof(pcap_pkthdr));
                int caplen = hdr.caplen;
                if (caplen <= 0 || caplen > packetData.Length) continue;
                Marshal.Copy(pd, packetData, 0, caplen);
                int off, version;
                if (!TryGetNetworkPayload(packetData, caplen, linkType, out off, out version)) continue;
                long ms = (long)hdr.ts.tv_sec * 1000L + hdr.ts.tv_usec / 1000L;
                EmitIpPacket(packetData, caplen, off, version, ms, udp, stdout, ref packets);
            }
        }
        catch (Exception ex)
        {
            flushStop.Set();
            flusher.Join();
            try { buffered.FlushNow(); } catch { }
            flushStop.Close();
            ErrorLine("capture_failed", ex.Message);
            pcap_close(handle);
            return 9;
        }
        flushStop.Set();
        flusher.Join();
        try { buffered.FlushNow(); } catch { }
        flushStop.Close();
        pcap_close(handle);
        StatusLine("{\"event\":\"stopped\",\"packets\":" + packets + ",\"backend\":\"npcap\"}");
        return 0;
    }

    // ---------- WinDivert backend (same WFP layer as zapret; sees plaintext UDP under zapret/VPN/WARP) ----------

    class WindivertInfo
    {
        public bool DllFound;
        public bool SysFound;
        public bool DriverInstalled;
        public bool Available;
        public string Dir = "";
        public string Dll = "";
        public string Error = "";
        public string Message = "";
    }

    static bool IsElevated()
    {
        try
        {
            using (System.Security.Principal.WindowsIdentity identity = System.Security.Principal.WindowsIdentity.GetCurrent())
            {
                return new System.Security.Principal.WindowsPrincipal(identity).IsInRole(System.Security.Principal.WindowsBuiltInRole.Administrator);
            }
        }
        catch { return false; }
    }

    static void AddCandidateDir(List<string> dirs, string dir)
    {
        if (string.IsNullOrEmpty(dir)) return;
        string full;
        try { full = Path.GetFullPath(dir.Trim().Trim('"')); } catch { return; }
        for (int i = 0; i < dirs.Count; i++)
        {
            if (string.Equals(dirs[i], full, StringComparison.OrdinalIgnoreCase)) return;
        }
        dirs.Add(full);
    }

    static string ExpandSystemRoot(string path)
    {
        if (string.IsNullOrEmpty(path)) return path;
        string win = Environment.GetEnvironmentVariable("SystemRoot");
        if (string.IsNullOrEmpty(win)) win = "C:\\Windows";
        string p = path.Trim().Trim('"');
        if (p.StartsWith("\\??\\", StringComparison.Ordinal)) p = p.Substring(4);
        if (p.StartsWith("\\SystemRoot\\", StringComparison.OrdinalIgnoreCase)) p = Path.Combine(win, p.Substring(12));
        else if (p.StartsWith("System32\\", StringComparison.OrdinalIgnoreCase)) p = Path.Combine(win, p);
        return p;
    }

    static string ServiceImageDir(string imagePath)
    {
        if (string.IsNullOrEmpty(imagePath)) return "";
        string path = imagePath.Trim().Trim('"');
        int exeIdx = path.IndexOf(".exe", StringComparison.OrdinalIgnoreCase);
        int sysIdx = path.IndexOf(".sys", StringComparison.OrdinalIgnoreCase);
        int cut = -1;
        if (exeIdx >= 0) cut = exeIdx + 4;
        if (sysIdx >= 0 && (cut < 0 || sysIdx + 4 < cut)) cut = sysIdx + 4;
        if (cut >= 0) path = path.Substring(0, cut);
        try { return Path.GetDirectoryName(path.Trim().Trim('"')) ?? ""; } catch { return ""; }
    }

    // MainModule.FileName fails with Access Denied for elevated processes (e.g. winws2 run as admin),
    // while OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION) + QueryFullProcessImageNameW works without elevation.
    static string ProcessImagePathSafe(Process proc)
    {
        try
        {
            string file = proc.MainModule.FileName;
            if (!string.IsNullOrEmpty(file)) return file;
        }
        catch { }
        IntPtr h = IntPtr.Zero;
        try
        {
            h = OpenProcess(0x1000, false, proc.Id);
            if (h == IntPtr.Zero) return "";
            StringBuilder sb = new StringBuilder(1024);
            int size = sb.Capacity;
            if (QueryFullProcessImageNameW(h, 0, sb, ref size) && size > 0) return sb.ToString();
        }
        catch { }
        finally
        {
            if (h != IntPtr.Zero) { try { CloseHandle(h); } catch { } }
        }
        return "";
    }

    static void AddZapretTreeDirs(List<string> dirs, string root)
    {
        if (string.IsNullOrEmpty(root)) return;
        AddCandidateDir(dirs, root);
        string bin = Path.Combine(root, "bin");
        AddCandidateDir(dirs, bin);
        try { AddCandidateDir(dirs, Path.GetDirectoryName(root.TrimEnd('\\', '/')) ?? ""); } catch { }
        try
        {
            if (!Directory.Exists(root)) return;
            string[] children = Directory.GetDirectories(root);
            int added = 0;
            for (int i = 0; i < children.Length && added < 16; i++)
            {
                string name;
                try { name = Path.GetFileName(children[i]); } catch { continue; }
                if (string.IsNullOrEmpty(name) || name.IndexOf("zapret", StringComparison.OrdinalIgnoreCase) < 0) continue;
                AddCandidateDir(dirs, children[i]);
                AddCandidateDir(dirs, Path.Combine(children[i], "bin"));
                added++;
            }
        }
        catch { }
    }

    static void AddCommonZapretDirs(List<string> dirs)
    {
        List<string> roots = new List<string>();
        try { AddCandidateDir(roots, Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory)); } catch { }
        try { AddCandidateDir(roots, Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments)); } catch { }
        try
        {
            string profile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            if (!string.IsNullOrEmpty(profile)) AddCandidateDir(roots, Path.Combine(profile, "Downloads"));
        }
        catch { }
        try { AddCandidateDir(roots, Environment.CurrentDirectory); } catch { }
        try { AddCandidateDir(roots, Path.GetPathRoot(Environment.SystemDirectory)); } catch { }
        for (int i = 0; i < roots.Count; i++)
        {
            try
            {
                if (!Directory.Exists(roots[i])) continue;
                string[] children = Directory.GetDirectories(roots[i]);
                int added = 0;
                for (int j = 0; j < children.Length && added < 16; j++)
                {
                    string name;
                    try { name = Path.GetFileName(children[j]); } catch { continue; }
                    if (string.IsNullOrEmpty(name) || name.IndexOf("zapret", StringComparison.OrdinalIgnoreCase) < 0) continue;
                    AddCandidateDir(dirs, children[j]);
                    AddCandidateDir(dirs, Path.Combine(children[j], "bin"));
                    try
                    {
                        string[] nested = Directory.GetDirectories(children[j]);
                        for (int k = 0; k < nested.Length && k < 8; k++)
                        {
                            string nestedName = Path.GetFileName(nested[k]);
                            if (string.IsNullOrEmpty(nestedName) || nestedName.IndexOf("zapret", StringComparison.OrdinalIgnoreCase) < 0) continue;
                            AddCandidateDir(dirs, nested[k]);
                            AddCandidateDir(dirs, Path.Combine(nested[k], "bin"));
                        }
                    }
                    catch { }
                    added++;
                }
            }
            catch { }
        }
    }

    static void AddUninstallZapretDirs(List<string> dirs)
    {
        RegistryKey[] hives = new RegistryKey[] { Registry.LocalMachine, Registry.CurrentUser };
        string[] subPaths = new string[]
        {
            @"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
            @"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"
        };
        for (int h = 0; h < hives.Length; h++)
        {
            for (int s = 0; s < subPaths.Length; s++)
            {
                try
                {
                    using (RegistryKey uninstall = hives[h].OpenSubKey(subPaths[s]))
                    {
                        if (uninstall == null) continue;
                        string[] names = uninstall.GetSubKeyNames();
                        for (int i = 0; i < names.Length; i++)
                        {
                            try
                            {
                                using (RegistryKey key = uninstall.OpenSubKey(names[i]))
                                {
                                    if (key == null) continue;
                                    string display = key.GetValue("DisplayName") as string;
                                    string location = key.GetValue("InstallLocation") as string;
                                    string icon = key.GetValue("DisplayIcon") as string;
                                    bool match =
                                        (!string.IsNullOrEmpty(display) && display.IndexOf("zapret", StringComparison.OrdinalIgnoreCase) >= 0) ||
                                        (!string.IsNullOrEmpty(location) && location.IndexOf("zapret", StringComparison.OrdinalIgnoreCase) >= 0) ||
                                        (!string.IsNullOrEmpty(icon) && icon.IndexOf("zapret", StringComparison.OrdinalIgnoreCase) >= 0);
                                    if (!match) continue;
                                    if (!string.IsNullOrEmpty(location))
                                    {
                                        string loc = location.Split(',')[0].Trim().Trim('"');
                                        AddCandidateDir(dirs, loc);
                                        AddCandidateDir(dirs, Path.Combine(loc, "bin"));
                                    }
                                    if (!string.IsNullOrEmpty(icon))
                                    {
                                        string iconPath = icon.Split(',')[0].Trim().Trim('"');
                                        try { AddCandidateDir(dirs, Path.GetDirectoryName(iconPath) ?? ""); } catch { }
                                    }
                                }
                            }
                            catch { }
                        }
                    }
                }
                catch { }
            }
        }
    }

    static string FindWinDivertDir(string hint, out bool sysFound, out bool driverInstalled)
    {
        sysFound = false;
        driverInstalled = false;
        List<string> dirs = new List<string>();
        string win = Environment.GetEnvironmentVariable("SystemRoot");
        if (string.IsNullOrEmpty(win)) win = "C:\\Windows";
        string pf = Environment.GetEnvironmentVariable("ProgramFiles");
        string pf86 = Environment.GetEnvironmentVariable("ProgramFiles(x86)");
        string localApp = Environment.GetEnvironmentVariable("LOCALAPPDATA");
        string roamingApp = Environment.GetEnvironmentVariable("APPDATA");

        // 1. Running zapret/Flowseal processes: their own WinDivert.dll matches the driver already loaded.
        string[] processNames = new string[] { "winws2", "winws", "winws64", "winws2_64", "winws_legacy", "zapret", "zapret2" };
        for (int i = 0; i < processNames.Length; i++)
        {
            Process[] procs = null;
            try { procs = Process.GetProcessesByName(processNames[i]); } catch { procs = null; }
            if (procs == null) continue;
            for (int j = 0; j < procs.Length; j++)
            {
                try
                {
                    string file = ProcessImagePathSafe(procs[j]);
                    if (string.IsNullOrEmpty(file)) continue;
                    string dir = Path.GetDirectoryName(file);
                    AddCandidateDir(dirs, dir);
                    if (!string.IsNullOrEmpty(dir))
                    {
                        AddCandidateDir(dirs, Path.Combine(dir, "bin"));
                        try { AddCandidateDir(dirs, Path.GetDirectoryName(dir.TrimEnd('\\', '/')) ?? ""); } catch { }
                    }
                }
                catch { }
                finally { try { procs[j].Dispose(); } catch { } }
            }
        }
        AddCandidateDir(dirs, hint);
        AddCandidateDir(dirs, Environment.GetEnvironmentVariable("AO_LIANA_WINDIVERT_DIR"));

        // 2. Registered services (zapret service or installed WinDivert driver).
        try
        {
            using (RegistryKey services = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services"))
            {
                if (services != null)
                {
                    string[] names = services.GetSubKeyNames();
                    for (int i = 0; i < names.Length; i++)
                    {
                        string name = names[i];
                        bool windivertName = name.IndexOf("windivert", StringComparison.OrdinalIgnoreCase) >= 0;
                        bool zapretName = name.IndexOf("zapret", StringComparison.OrdinalIgnoreCase) >= 0 || name.IndexOf("winws", StringComparison.OrdinalIgnoreCase) >= 0;
                        if (!windivertName && !zapretName) continue;
                        if (windivertName) driverInstalled = true;
                        try
                        {
                            using (RegistryKey key = services.OpenSubKey(name))
                            {
                                if (key == null) continue;
                                string image = key.GetValue("ImagePath") as string;
                                if (string.IsNullOrEmpty(image)) continue;
                                string expanded = ExpandSystemRoot(image);
                                string imageDir = ServiceImageDir(expanded);
                                AddCandidateDir(dirs, imageDir);
                                if (!string.IsNullOrEmpty(imageDir))
                                {
                                    AddCandidateDir(dirs, Path.Combine(imageDir, "bin"));
                                    try { AddCandidateDir(dirs, Path.GetDirectoryName(imageDir.TrimEnd('\\', '/')) ?? ""); } catch { }
                                }
                            }
                        }
                        catch { }
                    }
                }
            }
        }
        catch { }

        // 3. Standard install locations.
        if (!string.IsNullOrEmpty(pf))
        {
            AddCandidateDir(dirs, Path.Combine(pf, "WinDivert"));
            AddCandidateDir(dirs, Path.Combine(pf, "zapret"));
            AddCandidateDir(dirs, Path.Combine(pf, "zapret", "bin"));
            AddCandidateDir(dirs, Path.Combine(pf, "zapret2"));
            AddCandidateDir(dirs, Path.Combine(pf, "zapret2", "bin"));
        }
        if (!string.IsNullOrEmpty(pf86))
        {
            AddCandidateDir(dirs, Path.Combine(pf86, "WinDivert"));
            AddCandidateDir(dirs, Path.Combine(pf86, "zapret"));
            AddCandidateDir(dirs, Path.Combine(pf86, "zapret", "bin"));
            AddCandidateDir(dirs, Path.Combine(pf86, "zapret2"));
            AddCandidateDir(dirs, Path.Combine(pf86, "zapret2", "bin"));
        }
        if (!string.IsNullOrEmpty(localApp))
        {
            AddCandidateDir(dirs, Path.Combine(localApp, "zapret"));
            AddCandidateDir(dirs, Path.Combine(localApp, "zapret", "bin"));
            AddCandidateDir(dirs, Path.Combine(localApp, "zapret2"));
            AddCandidateDir(dirs, Path.Combine(localApp, "zapret2", "bin"));
            AddCandidateDir(dirs, Path.Combine(localApp, "Programs", "zapret"));
            AddCandidateDir(dirs, Path.Combine(localApp, "Programs", "zapret", "bin"));
        }
        if (!string.IsNullOrEmpty(roamingApp))
        {
            AddCandidateDir(dirs, Path.Combine(roamingApp, "zapret"));
            AddCandidateDir(dirs, Path.Combine(roamingApp, "zapret", "bin"));
        }

        // 4. Uninstall entries (Flowseal installs that registered themselves).
        AddUninstallZapretDirs(dirs);

        // 5. Our own application directory (bundled WinDivert.dll is not shipped, but user may place it there).
        try { AddZapretTreeDirs(dirs, AppDomain.CurrentDomain.BaseDirectory); } catch { }
        try
        {
            string exe = GetProcessExePath();
            if (!string.IsNullOrEmpty(exe))
            {
                string exeDir = Path.GetDirectoryName(exe);
                AddCandidateDir(dirs, exeDir);
                AddCandidateDir(dirs, Path.Combine(exeDir, "bin"));
            }
        }
        catch { }

        // 6. Common unpack locations of Flowseal/bol-van bundles (Desktop, Downloads, drive root).
        AddCommonZapretDirs(dirs);

        // 7. System and working directories as a last resort.
        AddCandidateDir(dirs, Path.Combine(win, "System32"));
        AddCandidateDir(dirs, Path.Combine(win, "System32", "drivers"));
        AddCandidateDir(dirs, Environment.CurrentDirectory);

        // Prefer a directory that has both WinDivert.dll and WinDivert64.sys, then any WinDivert.dll.
        for (int pass = 0; pass < 2; pass++)
        {
            for (int i = 0; i < dirs.Count; i++)
            {
                try
                {
                    if (!File.Exists(Path.Combine(dirs[i], "WinDivert.dll"))) continue;
                    bool sys = File.Exists(Path.Combine(dirs[i], "WinDivert64.sys"));
                    if (pass == 0 && !sys) continue;
                    sysFound = sys;
                    return dirs[i];
                }
                catch { }
            }
        }
        return null;
    }

    static bool LoadWindivert(string dir)
    {
        if (windivertLoadTried) return wdOpen != null;
        windivertLoadTried = true;
        if (string.IsNullOrEmpty(dir)) { windivertLoadError = "windivert_missing"; return false; }
        string dll = Path.Combine(dir, "WinDivert.dll");
        try { SetDllDirectory(dir); } catch { }
        IntPtr module = LoadLibrary(dll);
        if (module == IntPtr.Zero)
        {
            int err = Marshal.GetLastWin32Error();
            windivertLoadError = err == 193 ? "windivert_bad_arch" : "windivert_missing";
            return false;
        }
        IntPtr pOpen = GetProcAddress(module, "WinDivertOpen");
        IntPtr pRecv = GetProcAddress(module, "WinDivertRecv");
        IntPtr pShutdown = GetProcAddress(module, "WinDivertShutdown");
        IntPtr pClose = GetProcAddress(module, "WinDivertClose");
        IntPtr pSetParam = GetProcAddress(module, "WinDivertSetParam");
        if (pOpen == IntPtr.Zero || pRecv == IntPtr.Zero || pShutdown == IntPtr.Zero || pClose == IntPtr.Zero)
        {
            windivertLoadError = "windivert_unavailable";
            return false;
        }
        wdOpen = (WinDivertOpenFn)Marshal.GetDelegateForFunctionPointer(pOpen, typeof(WinDivertOpenFn));
        wdRecv = (WinDivertRecvFn)Marshal.GetDelegateForFunctionPointer(pRecv, typeof(WinDivertRecvFn));
        wdShutdown = (WinDivertShutdownFn)Marshal.GetDelegateForFunctionPointer(pShutdown, typeof(WinDivertShutdownFn));
        wdClose = (WinDivertCloseFn)Marshal.GetDelegateForFunctionPointer(pClose, typeof(WinDivertCloseFn));
        if (pSetParam != IntPtr.Zero)
            wdSetParam = (WinDivertSetParamFn)Marshal.GetDelegateForFunctionPointer(pSetParam, typeof(WinDivertSetParamFn));
        windivertModule = module;
        windivertDir = dir;
        return true;
    }

    static WindivertInfo ProbeWindivert(string hint)
    {
        WindivertInfo info = new WindivertInfo();
        bool sysFound = false, driver = false;
        string dir = FindWinDivertDir(hint, out sysFound, out driver);
        info.DriverInstalled = driver;
        if (dir == null)
        {
            info.Error = "windivert_missing";
            info.Message = "WinDivert.dll was not found (install zapret or place WinDivert.dll and WinDivert64.sys next to capture-host.exe)";
            return info;
        }
        info.DllFound = true;
        info.Dir = dir;
        info.Dll = Path.Combine(dir, "WinDivert.dll");
        info.SysFound = sysFound;
        if (!LoadWindivert(dir))
        {
            info.Error = windivertLoadError.Length > 0 ? windivertLoadError : "windivert_unavailable";
            info.Message = "Could not load WinDivert.dll";
            return info;
        }
        if (!sysFound && !driver)
        {
            info.Error = "windivert_driver_missing";
            info.Message = "WinDivert64.sys was not found next to WinDivert.dll";
            return info;
        }
        info.Available = true;
        return info;
    }

    static int WindivertProbe()
    {
        string hint = Environment.GetEnvironmentVariable("AO_LIANA_WINDIVERT_DIR") ?? "";
        WindivertInfo info = ProbeWindivert(hint);
        bool elevated = IsElevated();
        StringBuilder sb = new StringBuilder();
        sb.Append("{\"ok\":true,\"backend\":\"windivert\"");
        sb.Append(",\"available\":").Append(info.Available ? "true" : "false");
        sb.Append(",\"dllFound\":").Append(info.DllFound ? "true" : "false");
        sb.Append(",\"sysFound\":").Append(info.SysFound ? "true" : "false");
        sb.Append(",\"driverInstalled\":").Append(info.DriverInstalled ? "true" : "false");
        sb.Append(",\"elevated\":").Append(elevated ? "true" : "false");
        sb.Append(",\"dir\":\"").Append(JsonEscape(info.Dir)).Append("\"");
        sb.Append(",\"error\":\"").Append(JsonEscape(info.Error)).Append("\"");
        sb.Append(",\"message\":\"").Append(JsonEscape(info.Message)).Append("\"}");
        WriteStdoutJson(sb.ToString());
        return info.Available ? 0 : 2;
    }

    // Framed loopback IPC for the elevated WinDivert worker:
    // handshake "AO-LIANA-WD <token>\n", then frames [type:1][uint32 BE length][body].
    // type 1 = capture record block ([uint32 BE recordLength][record]), type 2 = JSON status line.
    class FrameWriter
    {
        readonly Stream stream;
        readonly object sync = new object();
        readonly byte[] header = new byte[5];
        public FrameWriter(Stream stream) { this.stream = stream; }
        public void WriteFrame(byte type, byte[] body, int offset, int count)
        {
            header[0] = type;
            header[1] = (byte)(count >> 24);
            header[2] = (byte)(count >> 16);
            header[3] = (byte)(count >> 8);
            header[4] = (byte)count;
            lock (sync)
            {
                stream.Write(header, 0, 5);
                if (count > 0) stream.Write(body, offset, count);
                stream.Flush();
            }
        }
        public void WriteJson(string line)
        {
            if (line == null) return;
            byte[] bytes = Encoding.UTF8.GetBytes(line);
            WriteFrame(2, bytes, 0, bytes.Length);
        }
    }

    class FrameRecordStream : Stream
    {
        readonly FrameWriter writer;
        readonly byte[] header = new byte[4];
        readonly byte[] body = new byte[4 + 65535 + 12];
        int headerLen = 0;
        int bodyLen = 0;
        int need = -1;
        readonly object sync = new object();
        public FrameRecordStream(FrameWriter writer) { this.writer = writer; }
        public override bool CanRead { get { return false; } }
        public override bool CanSeek { get { return false; } }
        public override bool CanWrite { get { return true; } }
        public override long Length { get { throw new NotSupportedException(); } }
        public override long Position { get { throw new NotSupportedException(); } set { throw new NotSupportedException(); } }
        public override void Flush() { }
        public override int Read(byte[] buffer, int offset, int count) { throw new NotSupportedException(); }
        public override long Seek(long offset, SeekOrigin origin) { throw new NotSupportedException(); }
        public override void SetLength(long value) { throw new NotSupportedException(); }
        void FlushRecord()
        {
            writer.WriteFrame(1, body, 0, 4 + need);
            need = -1;
            headerLen = 0;
            bodyLen = 0;
        }
        public override void Write(byte[] buffer, int offset, int count)
        {
            if (count <= 0) return;
            lock (sync)
            {
                int pos = offset;
                int end = offset + count;
                while (pos < end)
                {
                    if (need < 0)
                    {
                        int take = Math.Min(4 - headerLen, end - pos);
                        Buffer.BlockCopy(buffer, pos, header, headerLen, take);
                        headerLen += take;
                        pos += take;
                        if (headerLen < 4) break;
                        need = (header[0] << 24) | (header[1] << 16) | (header[2] << 8) | header[3];
                        if (need < 0 || need > 65535 + 12) { headerLen = 0; need = -1; continue; }
                        Buffer.BlockCopy(header, 0, body, 0, 4);
                        bodyLen = 0;
                        if (need == 0) FlushRecord();
                        continue;
                    }
                    int take2 = Math.Min(need - bodyLen, end - pos);
                    Buffer.BlockCopy(buffer, pos, body, 4 + bodyLen, take2);
                    bodyLen += take2;
                    pos += take2;
                    if (bodyLen >= need) FlushRecord();
                }
            }
        }
    }

    static int windivertStopWatchdog = 0;

    static void RequestWindivertStop()
    {
        stopRequested = true;
        IntPtr h = wdHandle;
        if (h != IntPtr.Zero)
        {
            try { if (wdShutdown != null) wdShutdown(h, WindivertShutdownBoth); } catch { }
        }
        if (Interlocked.Exchange(ref windivertStopWatchdog, 1) == 0)
        {
            try
            {
                Thread watchdog = new Thread(delegate()
                {
                    Thread.Sleep(3000);
                    Environment.Exit(0);
                });
                watchdog.IsBackground = true;
                watchdog.Start();
            }
            catch { }
        }
    }

    static void WindivertSocketWatcher(NetworkStream stream)
    {
        try
        {
            byte[] buf = new byte[256];
            StringBuilder line = new StringBuilder();
            while (true)
            {
                int n = stream.Read(buf, 0, buf.Length);
                if (n <= 0) break;
                for (int i = 0; i < n; i++)
                {
                    char c = (char)buf[i];
                    if (c == '\n')
                    {
                        if (line.ToString().Trim() == "stop") { RequestWindivertStop(); return; }
                        line.Length = 0;
                    }
                    else if (c != '\r' && line.Length < 64) line.Append(c);
                }
            }
        }
        catch { }
        RequestWindivertStop();
    }

    static string ClassifyWindivertOpenError(int err, bool elevated)
    {
        if (err == 5) return elevated ? "windivert_access_denied" : "windivert_no_admin";
        if (err == 2) return "windivert_driver_missing";
        if (err == 577 || err == 1275) return "windivert_driver_blocked";
        if (err == 654) return "windivert_driver_conflict";
        if (err == 1060) return "windivert_driver_missing";
        return "windivert_open_failed";
    }

    static int RunWindivertWorker(int port, string token, string hint)
    {
        TcpClient client = null;
        NetworkStream stream = null;
        try
        {
            for (int attempt = 0; attempt < 25; attempt++)
            {
                try
                {
                    client = new TcpClient();
                    client.NoDelay = true;
                    client.Connect("127.0.0.1", port);
                    break;
                }
                catch
                {
                    try { if (client != null) client.Close(); } catch { }
                    client = null;
                    Thread.Sleep(200);
                }
            }
            if (client == null)
            {
                ErrorLine("windivert_connect_failed", "Could not connect to the AO Liana capture service");
                return 11;
            }
            stream = client.GetStream();
            byte[] hello = Encoding.ASCII.GetBytes("AO-LIANA-WD " + token + "\n");
            stream.Write(hello, 0, hello.Length);
            stream.Flush();
            FrameWriter frames = new FrameWriter(stream);
            jsonLineSink = delegate(string line) { frames.WriteJson(line); };
            Thread watcher = new Thread(delegate() { WindivertSocketWatcher(stream); });
            watcher.IsBackground = true;
            watcher.Start();

            if (!IsElevated())
            {
                ErrorLine("windivert_no_admin", "Administrator rights are required for WinDivert capture");
                return 2;
            }
            WindivertInfo info = ProbeWindivert(hint);
            if (!info.Available || wdOpen == null)
            {
                ErrorLine(info.Error.Length > 0 ? info.Error : "windivert_unavailable", info.Message);
                return 2;
            }
            IntPtr handle = wdOpen(AlbionUdpFilterWinDivert, WindivertLayerNetwork, WindivertPriority, WindivertFlagSniff | WindivertFlagRecvOnly);
            // WinDivertOpen returns INVALID_HANDLE_VALUE (-1) on failure, not NULL.
            if (handle == IntPtr.Zero || handle == InvalidHandleValue)
            {
                int err = Marshal.GetLastWin32Error();
                ErrorLine(ClassifyWindivertOpenError(err, true), "WinDivertOpen failed with error " + err);
                return 3;
            }
            wdHandle = handle;
            if (stopRequested)
            {
                try { wdShutdown(handle, WindivertShutdownBoth); } catch { }
            }

            StatusLine("{\"event\":\"ready\",\"adapter\":\"WinDivert\",\"linktype\":0,\"backend\":\"windivert\"}");

            FrameRecordStream recordStream = new FrameRecordStream(frames);
            stdoutStream = recordStream;
            byte[] packet = new byte[131072];
            byte[] addr = new byte[256];
            byte[] udp = new byte[65536 + 16];
            long packets = 0;
            int exitCode = 0;
            while (!stopRequested)
            {
                uint recvLen;
                bool ok = wdRecv(handle, packet, (uint)packet.Length, out recvLen, addr);
                if (!ok)
                {
                    int err = Marshal.GetLastWin32Error();
                    if (stopRequested && (err == 232 || err == 995 || err == 6)) break;
                    if (err == 122 || err == 997) continue;
                    ErrorLine("windivert_recv_failed", "WinDivertRecv failed with error " + err);
                    exitCode = 9;
                    break;
                }
                if (recvLen < 20) continue;
                int caplen = (int)recvLen;
                if (caplen > packet.Length) caplen = packet.Length;
                long ms = (long)(DateTime.UtcNow - UnixEpoch).TotalMilliseconds;
                int version = (packet[0] >> 4) == 6 ? 6 : 4;
                EmitIpPacket(packet, caplen, 0, version, ms, udp, recordStream, ref packets);
            }
            wdHandle = IntPtr.Zero;
            try { wdClose(handle); } catch { }
            StatusLine("{\"event\":\"stopped\",\"packets\":" + packets + ",\"backend\":\"windivert\"}");
            return exitCode;
        }
        catch (Exception ex)
        {
            ErrorLine("windivert_failed", ex.Message);
            return 10;
        }
        finally
        {
            try { if (stream != null) stream.Close(); } catch { }
            try { if (client != null) client.Close(); } catch { }
        }
    }

    static string GetProcessExePath()
    {
        try { return Process.GetCurrentProcess().MainModule.FileName; } catch { }
        try { return System.Reflection.Assembly.GetExecutingAssembly().Location; } catch { }
        return "";
    }

    static int ElevateWindivertWorker(int port, string token, string hint)
    {
        string exe = GetProcessExePath();
        if (string.IsNullOrEmpty(exe))
        {
            ErrorLine("windivert_elevation_failed", "Could not resolve the helper executable path");
            return 10;
        }
        string cleanHint = (hint ?? "").Replace("\"", "");
        SHELLEXECUTEINFO info = new SHELLEXECUTEINFO();
        info.cbSize = Marshal.SizeOf(typeof(SHELLEXECUTEINFO));
        info.fMask = 0x00000040; // SEE_MASK_NOCLOSEPROCESS
        info.lpVerb = "runas";
        info.lpFile = exe;
        info.lpParameters = "--windivert-worker " + port + " " + token + " \"" + cleanHint + "\"";
        info.lpDirectory = Path.GetDirectoryName(exe);
        info.nShow = 0; // SW_HIDE
        StatusLine("{\"event\":\"elevating\",\"backend\":\"windivert\"}");
        if (!ShellExecuteExW(ref info))
        {
            int err = Marshal.GetLastWin32Error();
            if (err == 1223)
            {
                ErrorLine("windivert_elevation_cancelled", "Administrator elevation was cancelled");
                return 1223;
            }
            ErrorLine("windivert_elevation_failed", "ShellExecuteEx failed with error " + err);
            return 10;
        }
        int code = 0;
        if (info.hProcess != IntPtr.Zero)
        {
            WaitForSingleObject(info.hProcess, 0xFFFFFFFF);
            uint exitCode;
            if (GetExitCodeProcess(info.hProcess, out exitCode)) code = (int)exitCode;
            CloseHandle(info.hProcess);
        }
        return code;
    }

    static int Main(string[] args)
    {
        try
        {
            stdoutStream = Console.OpenStandardOutput();
            stderrStream = Console.OpenStandardError();
            if (args.Length >= 1 && args[0] == "--windivert-probe")
            {
                return WindivertProbe();
            }
            if (args.Length >= 3 && args[0] == "--capture-windivert")
            {
                int port;
                if (!int.TryParse(args[1], out port) || port <= 0 || port > 65535)
                {
                    ErrorLine("bad_args", "Invalid port");
                    return 1;
                }
                string hint = args.Length >= 4 ? args[3] : (Environment.GetEnvironmentVariable("AO_LIANA_WINDIVERT_DIR") ?? "");
                if (IsElevated()) return RunWindivertWorker(port, args[2], hint);
                return ElevateWindivertWorker(port, args[2], hint);
            }
            if (args.Length >= 3 && args[0] == "--windivert-worker")
            {
                int port;
                if (!int.TryParse(args[1], out port) || port <= 0 || port > 65535)
                {
                    ErrorLine("bad_args", "Invalid port");
                    return 1;
                }
                string hint = args.Length >= 4 ? args[3] : (Environment.GetEnvironmentVariable("AO_LIANA_WINDIVERT_DIR") ?? "");
                return RunWindivertWorker(port, args[2], hint);
            }
            PrepareNpcap();
            if (args.Length >= 1 && args[0] == "--list")
            {
                return ListAdapters();
            }
            if (args.Length >= 2 && args[0] == "--capture")
            {
                string target = args[1];
                string message;
                string code = NpcapStatus(out message);
                if (code.Length > 0)
                {
                    ErrorLine(code, message);
                    return 2;
                }
                return RunNpcapCapture(target, AlbionUdpFilter);
            }
            Console.Error.WriteLine("{\"event\":\"error\",\"code\":\"bad_args\",\"message\":\"Usage: CaptureHost --list | --capture <adapter> | --windivert-probe | --capture-windivert <port> <token> [dir]\"}");
            return 1;
        }
        catch (DllNotFoundException)
        {
            if (args.Length >= 1 && args[0] == "--list")
            {
                WriteStdoutJson("{\"ok\":false,\"adapters\":[],\"error\":\"npcap_missing\",\"message\":\"Npcap is not installed\"}");
            }
            else if (args.Length >= 1 && args[0] == "--windivert-probe")
            {
                WriteStdoutJson("{\"ok\":true,\"available\":false,\"backend\":\"windivert\",\"error\":\"windivert_missing\",\"message\":\"WinDivert.dll was not found\"}");
            }
            else
            {
                ErrorLine("npcap_missing", "Npcap is not installed");
            }
            return 2;
        }
        catch (BadImageFormatException)
        {
            if (args.Length >= 1 && args[0] == "--list")
            {
                WriteStdoutJson("{\"ok\":false,\"adapters\":[],\"error\":\"npcap_bad_arch\",\"message\":\"Npcap library architecture mismatch\"}");
            }
            else if (args.Length >= 1 && args[0] == "--windivert-probe")
            {
                WriteStdoutJson("{\"ok\":true,\"available\":false,\"backend\":\"windivert\",\"error\":\"windivert_bad_arch\",\"message\":\"WinDivert library architecture mismatch\"}");
            }
            else
            {
                ErrorLine("npcap_bad_arch", "Npcap library architecture mismatch");
            }
            return 2;
        }
        catch (Exception ex)
        {
            if (args.Length >= 1 && args[0] == "--windivert-probe")
            {
                WriteStdoutJson("{\"ok\":true,\"available\":false,\"backend\":\"windivert\",\"error\":\"windivert_unavailable\",\"message\":\"" + JsonEscape(ex.Message) + "\"}");
                return 2;
            }
            ErrorLine("unexpected", ex.Message);
            return 10;
        }
    }
}
