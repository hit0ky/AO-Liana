using System;
using System.Collections.Generic;
using System.IO;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

// Passive capture helper for AO Liana.
// Backend: Npcap (wpcap.dll) only.
// Modes:
//   CaptureHost.exe --list
//     stdout: {"ok":true,"adapters":[{index,name,description,flags,ipv4[],up,running,wireless}],"error":"","backend":"npcap"}
//   CaptureHost.exe --capture <adapter name or index>
//     stderr: JSON status lines {"event":"ready",...,"backend":"npcap"} / {"event":"error","code":"...","message":"..."}
//     stdout: binary records per UDP datagram:
//       [uint32 BE recordLength][int64 BE timestampMs UTC][uint16 BE srcPort][uint16 BE dstPort][udp payload]
//       where recordLength = 12 + payload length.
// Capture is read-only and local: only Albion Online UDP ports are captured and no data is sent anywhere.
// The process exits when stdin closes or receives "stop" on stdin.
class CaptureHost
{
    const string AlbionUdpFilter = "udp and (port 4535 or port 5055 or port 5056 or port 5057 or port 5058)";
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
    static readonly object stderrLock = new object();
    static volatile bool stopRequested = false;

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

    static void WriteStdoutJson(string json)
    {
        byte[] bytes = Encoding.UTF8.GetBytes(json + "\n");
        WriteAll(OutStream(), bytes, bytes.Length);
    }

    static void StatusLine(string json)
    {
        try
        {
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
        if (TextHasAny(text, "virtual", "vpn", "tap", "tun", "hyper-v", "vmware", "virtualbox", "radmin", "wintun", "loopback")) score -= 40;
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

    static void WriteUdpRecord(byte[] data, int limit, int u, long ms, byte[] lenBuf, byte[] udp, Stream stdout, ref long packets)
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

        int recLen = 12 + plen;
        lenBuf[0] = (byte)(recLen >> 24);
        lenBuf[1] = (byte)(recLen >> 16);
        lenBuf[2] = (byte)(recLen >> 8);
        lenBuf[3] = (byte)recLen;
        udp[0] = (byte)(ms >> 56);
        udp[1] = (byte)(ms >> 48);
        udp[2] = (byte)(ms >> 40);
        udp[3] = (byte)(ms >> 32);
        udp[4] = (byte)(ms >> 24);
        udp[5] = (byte)(ms >> 16);
        udp[6] = (byte)(ms >> 8);
        udp[7] = (byte)ms;
        udp[8] = (byte)(sp >> 8);
        udp[9] = (byte)sp;
        udp[10] = (byte)(dp >> 8);
        udp[11] = (byte)dp;
        Buffer.BlockCopy(data, poff, udp, 12, plen);
        WriteAll(stdout, lenBuf, 4);
        WriteAll(stdout, udp, recLen);
        packets++;
    }

    static void EmitIpv4Udp(byte[] data, int caplen, int off, long ms, byte[] lenBuf, byte[] udp, Stream stdout, ref long packets)
    {
        if (caplen < off + 20) return;
        if ((data[off] >> 4) != 4) return;
        int ihl = (data[off] & 0x0f) * 4;
        if (ihl < 20 || caplen < off + ihl) return;
        if (data[off + 9] != 17) return;
        int fragField = (data[off + 6] << 8) | data[off + 7];
        if ((fragField & 0x3fff) != 0) return;
        int totalLen = (data[off + 2] << 8) | data[off + 3];
        int limit = caplen;
        if (totalLen >= ihl && off + totalLen < limit) limit = off + totalLen;
        WriteUdpRecord(data, limit, off + ihl, ms, lenBuf, udp, stdout, ref packets);
    }

    static void EmitIpv6Udp(byte[] data, int caplen, int off, long ms, byte[] lenBuf, byte[] udp, Stream stdout, ref long packets)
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
                next = data[pos];
                int fragField = (data[pos + 2] << 8) | data[pos + 3];
                if ((fragField & 0xfff9) != 0) return;
                pos += 8;
            }
            else return;
        }
        if (next != 17) return;
        WriteUdpRecord(data, limit, pos, ms, lenBuf, udp, stdout, ref packets);
    }

    static void EmitIpPacket(byte[] data, int caplen, int off, int version, long ms, byte[] lenBuf, byte[] udp, Stream stdout, ref long packets)
    {
        if (version == 4) EmitIpv4Udp(data, caplen, off, ms, lenBuf, udp, stdout, ref packets);
        else if (version == 6) EmitIpv6Udp(data, caplen, off, ms, lenBuf, udp, stdout, ref packets);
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

        Stream stdout = OutStream();
        byte[] lenBuf = new byte[4];
        byte[] udp = new byte[65536 + 12];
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
                if (caplen <= 0) continue;
                byte[] data = new byte[caplen];
                Marshal.Copy(pd, data, 0, caplen);
                int off, version;
                if (!TryGetNetworkPayload(data, caplen, linkType, out off, out version)) continue;
                long ms = (long)hdr.ts.tv_sec * 1000L + hdr.ts.tv_usec / 1000L;
                EmitIpPacket(data, caplen, off, version, ms, lenBuf, udp, stdout, ref packets);
            }
        }
        catch (Exception ex)
        {
            ErrorLine("capture_failed", ex.Message);
            pcap_close(handle);
            return 9;
        }
        pcap_close(handle);
        StatusLine("{\"event\":\"stopped\",\"packets\":" + packets + ",\"backend\":\"npcap\"}");
        return 0;
    }

    static int Main(string[] args)
    {
        try
        {
            stdoutStream = Console.OpenStandardOutput();
            stderrStream = Console.OpenStandardError();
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
            Console.Error.WriteLine("{\"event\":\"error\",\"code\":\"bad_args\",\"message\":\"Usage: CaptureHost --list | --capture <adapter>\"}");
            return 1;
        }
        catch (DllNotFoundException)
        {
            if (args.Length >= 1 && args[0] == "--list")
            {
                WriteStdoutJson("{\"ok\":false,\"adapters\":[],\"error\":\"npcap_missing\",\"message\":\"Npcap is not installed\"}");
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
            else
            {
                ErrorLine("npcap_bad_arch", "Npcap library architecture mismatch");
            }
            return 2;
        }
        catch (Exception ex)
        {
            ErrorLine("unexpected", ex.Message);
            return 10;
        }
    }
}
