using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

// Passive capture helper for AO Liana.
// Backend: Npcap (wpcap.dll) only.
// Modes:
//   CaptureHost.exe --list
//     stdout: {"ok":true,"adapters":[{index,name,description,flags,ipv4[],up,running,wireless}],"error":"","backend":"npcap"}
//   CaptureHost.exe --capture <adapter name or index> [--filter "<bpf>"]
//     stderr: JSON status lines {"event":"ready",...,"backend":"npcap"} / {"event":"error","code":"...","message":"..."}
//     stdout: binary records per UDP datagram:
//       [uint32 BE recordLength][int64 BE timestampMs UTC][uint16 BE srcPort][uint16 BE dstPort][udp payload]
//       where recordLength = 12 + payload length.
// The process exits when stdin closes or receives "stop" on stdin.
class CaptureHost
{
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
        sb.Append("\"wireless\":").Append(wireless ? "true" : "false");
        sb.Append("}");
        return sb.ToString();
    }

    static string NpcapStatus(out string message)
    {
        message = "";
        if (Environment.GetEnvironmentVariable("AO_LIANA_CAPTURE_DISABLE_NPCAP") == "1")
        {
            message = "Npcap is not installed";
            return "npcap_missing";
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
            WriteStdoutJson("{\"ok\":false,\"adapters\":[],\"error\":\"npcap_unavailable\",\"message\":\"" + JsonEscape(message) + "\"}");
            return 2;
        }
        List<string> items = new List<string>();
        int index = 0;
        try
        {
            for (IntPtr p = alldevs; p != IntPtr.Zero; p = Marshal.ReadIntPtr(p))
            {
                items.Add(BuildAdapterJson(p, index));
                index++;
            }
        }
        finally
        {
            pcap_freealldevs(alldevs);
        }
        WriteStdoutJson("{\"ok\":true,\"adapters\":[" + string.Join(",", items.ToArray()) + "],\"error\":\"\",\"backend\":\"npcap\"}");
        return 0;
    }

    static int ListAdapters()
    {
        string message;
        string code = NpcapStatus(out message);
        if (code.Length > 0)
        {
            WriteStdoutJson("{\"ok\":false,\"adapters\":[],\"error\":\"" + code + "\",\"message\":\"" + JsonEscape(message) + "\"}");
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

    static void EmitUdpPacket(byte[] data, int caplen, int off, long ms, byte[] lenBuf, byte[] udp, Stream stdout, ref long packets)
    {
        if (caplen < off + 20) return;
        if ((data[off] >> 4) != 4) return;
        int ihl = (data[off] & 0x0f) * 4;
        if (ihl < 20 || caplen < off + ihl) return;
        if (data[off + 9] != 17) return;
        int fragField = (data[off + 6] << 8) | data[off + 7];
        if ((fragField & 0x3fff) != 0) return;
        int u = off + ihl;
        if (caplen < u + 8) return;
        int sp = (data[u] << 8) | data[u + 1];
        int dp = (data[u + 2] << 8) | data[u + 3];
        int ulen = (data[u + 4] << 8) | data[u + 5];
        if (ulen < 8) return;
        int plen = ulen - 8;
        int poff = u + 8;
        if (plen <= 0 || poff + plen > caplen) plen = caplen - poff;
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
            ErrorLine("open_failed", errbuf.ToString());
            return 5;
        }
        try { pcap_setbuff(handle, 16 * 1024 * 1024); } catch { }
        int linkType = pcap_datalink(handle);
        if (linkType != 1)
        {
            pcap_close(handle);
            ErrorLine("unsupported_linktype", "Unsupported link type " + linkType);
            return 6;
        }
        bpf_program fp = new bpf_program();
        if (pcap_compile(handle, ref fp, filter, 1, 0xffffffff) != 0)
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

        Thread watcher = new Thread(StdinWatcher);
        watcher.IsBackground = true;
        watcher.Start();

        StatusLine("{\"event\":\"ready\",\"adapter\":\"" + JsonEscape(chosenDescription) + "\",\"backend\":\"npcap\"}");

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
                if (caplen < 14) continue;
                byte[] data = new byte[caplen];
                Marshal.Copy(pd, data, 0, caplen);
                int off = 14;
                int ether = (data[12] << 8) | data[13];
                if (ether == 0x8100 || ether == 0x88a8)
                {
                    if (caplen < 18) continue;
                    off = 18;
                    ether = (data[16] << 8) | data[17];
                }
                if (ether != 0x0800) continue;
                long ms = (long)hdr.ts.tv_sec * 1000L + hdr.ts.tv_usec / 1000L;
                EmitUdpPacket(data, caplen, off, ms, lenBuf, udp, stdout, ref packets);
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
            if (args.Length >= 1 && args[0] == "--list")
            {
                return ListAdapters();
            }
            if (args.Length >= 2 && args[0] == "--capture")
            {
                string target = args[1];
                string filter = "udp and (port 4535 or port 5055 or port 5056 or port 5057 or port 5058)";
                for (int i = 2; i + 1 < args.Length; i++)
                {
                    if (args[i] == "--filter") filter = args[i + 1];
                }
                string message;
                string code = NpcapStatus(out message);
                if (code.Length > 0)
                {
                    ErrorLine(code, message);
                    return 2;
                }
                return RunNpcapCapture(target, filter);
            }
            Console.Error.WriteLine("{\"event\":\"error\",\"code\":\"bad_args\",\"message\":\"Usage: CaptureHost --list | --capture <adapter> [--filter <expr>]\"}");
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
