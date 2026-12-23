using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Threading;

// Passive capture helper for AO Liana.
// Backends: Npcap (preferred), WinDivert (bundled fallback), raw sockets (last resort).
// Modes:
//   CaptureHost.exe --list
//     stdout: {"ok":true,"adapters":[{index,name,description,flags,ipv4[],up,running,wireless}],"error":"","backend":"npcap|windivert"}
//   CaptureHost.exe --capture <adapter name or index> [--filter "<bpf>"]
//     stderr: JSON status lines {"event":"ready",...,"backend":"..."} / {"event":"error","code":"...","message":"..."}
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

    class ManagedAdapter
    {
        public int Index;
        public string Name;
        public string Description;
        public bool Up;
        public bool Running;
        public bool Loopback;
        public bool Wireless;
        public List<string> Ipv4 = new List<string>();
        public string PrimaryIPv4;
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

    [DllImport("WinDivert.dll", CallingConvention = CallingConvention.Cdecl, CharSet = CharSet.Ansi, SetLastError = true)]
    static extern IntPtr WinDivertOpen(string filter, int layer, short priority, ulong flags);

    [DllImport("WinDivert.dll", CallingConvention = CallingConvention.Cdecl, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    static extern bool WinDivertRecv(IntPtr handle, byte[] pPacket, uint packetLen, out uint pRecvLen, byte[] pAddr);

    [DllImport("WinDivert.dll", CallingConvention = CallingConvention.Cdecl, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    static extern bool WinDivertShutdown(IntPtr handle, int how);

    [DllImport("WinDivert.dll", CallingConvention = CallingConvention.Cdecl, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    static extern bool WinDivertClose(IntPtr handle);

    const int WINDIVERT_LAYER_NETWORK = 0;
    const ulong WINDIVERT_FLAG_SNIFF = 0x0001;
    const ulong WINDIVERT_FLAG_RECV_ONLY = 0x0004;
    const int WINDIVERT_SHUTDOWN_BOTH = 0x3;
    const int SIO_RCVALL = unchecked((int)0x98000001);
    const int ERROR_ACCESS_DENIED = 5;
    const int ERROR_INSUFFICIENT_BUFFER = 122;
    const int ERROR_NO_DATA = 232;
    const int ERROR_OPERATION_ABORTED = 995;
    static readonly int[] AlbionPorts = new int[] { 4535, 5055, 5056, 5057, 5058 };

    static Stream stdoutStream;
    static Stream stderrStream;
    static readonly object stdoutLock = new object();
    static readonly object stderrLock = new object();
    static readonly object activeLock = new object();
    static IntPtr activeDivertHandle = IntPtr.Zero;
    static Socket activeRawSocket = null;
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

    static void WriteStdoutJson(string json, Stream stream = null)
    {
        byte[] bytes = Encoding.UTF8.GetBytes(json + "\n");
        WriteAll(stream ?? OutStream(), bytes, bytes.Length);
    }

    static void StatusLine(string json, Stream stream = null)
    {
        try
        {
            byte[] bytes = Encoding.UTF8.GetBytes(json + "\n");
            lock (stderrLock)
            {
                Stream s = stream ?? ErrStream();
                s.Write(bytes, 0, bytes.Length);
                s.Flush();
            }
        }
        catch { }
    }

    static void ErrorLine(string code, string message, Stream stream = null)
    {
        StatusLine("{\"event\":\"error\",\"code\":\"" + JsonEscape(code) + "\",\"message\":\"" + JsonEscape(message) + "\"}", stream);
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

    static List<ManagedAdapter> GetManagedAdapters()
    {
        List<ManagedAdapter> list = new List<ManagedAdapter>();
        try
        {
            NetworkInterface[] nics = NetworkInterface.GetAllNetworkInterfaces();
            int index = 0;
            foreach (NetworkInterface nic in nics)
            {
                ManagedAdapter a = new ManagedAdapter();
                a.Index = index++;
                a.Name = nic.Id;
                a.Description = string.IsNullOrEmpty(nic.Description) ? nic.Name : nic.Description;
                a.Up = nic.OperationalStatus == OperationalStatus.Up;
                a.Running = a.Up;
                a.Loopback = nic.NetworkInterfaceType == NetworkInterfaceType.Loopback || nic.Id.ToLowerInvariant().Contains("loopback");
                a.Wireless = nic.NetworkInterfaceType == NetworkInterfaceType.Wireless80211;
                try
                {
                    foreach (UnicastIPAddressInformation ua in nic.GetIPProperties().UnicastAddresses)
                    {
                        if (ua.Address.AddressFamily != AddressFamily.InterNetwork) continue;
                        string ip = ua.Address.ToString();
                        a.Ipv4.Add(ip);
                        if (a.PrimaryIPv4 == null && !ip.StartsWith("169.254.")) a.PrimaryIPv4 = ip;
                    }
                    if (a.PrimaryIPv4 == null && a.Ipv4.Count > 0) a.PrimaryIPv4 = a.Ipv4[0];
                }
                catch { }
                list.Add(a);
            }
        }
        catch { }
        return list;
    }

    static string BuildManagedAdapterJson(ManagedAdapter a)
    {
        int flags = (a.Loopback ? 1 : 0) | (a.Up ? 2 : 0) | (a.Running ? 4 : 0) | (a.Wireless ? 8 : 0);
        StringBuilder ipv4 = new StringBuilder();
        foreach (string ip in a.Ipv4)
        {
            if (ipv4.Length > 0) ipv4.Append(",");
            ipv4.Append("\"").Append(JsonEscape(ip)).Append("\"");
        }
        StringBuilder sb = new StringBuilder();
        sb.Append("{");
        sb.Append("\"index\":").Append(a.Index).Append(",");
        sb.Append("\"name\":\"").Append(JsonEscape(a.Name)).Append("\",");
        sb.Append("\"description\":\"").Append(JsonEscape(a.Description)).Append("\",");
        sb.Append("\"flags\":").Append(flags).Append(",");
        sb.Append("\"ipv4\":[").Append(ipv4.ToString()).Append("],");
        sb.Append("\"loopback\":").Append(a.Loopback ? "true" : "false").Append(",");
        sb.Append("\"up\":").Append(a.Up ? "true" : "false").Append(",");
        sb.Append("\"running\":").Append(a.Running ? "true" : "false").Append(",");
        sb.Append("\"wireless\":").Append(a.Wireless ? "true" : "false");
        sb.Append("}");
        return sb.ToString();
    }

    static bool NpcapAvailable()
    {
        if (Environment.GetEnvironmentVariable("AO_LIANA_CAPTURE_DISABLE_NPCAP") == "1") return false;
        try
        {
            IntPtr alldevs;
            StringBuilder errbuf = new StringBuilder(256);
            if (pcap_findalldevs(out alldevs, errbuf) != 0) return false;
            pcap_freealldevs(alldevs);
            return true;
        }
        catch (DllNotFoundException) { return false; }
        catch (BadImageFormatException) { return false; }
        catch (EntryPointNotFoundException) { return false; }
    }

    static int ListNpcapAdapters()
    {
        IntPtr alldevs;
        StringBuilder errbuf = new StringBuilder(256);
        if (pcap_findalldevs(out alldevs, errbuf) != 0)
        {
            return ListManagedAdapters();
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

    static int ListManagedAdapters()
    {
        List<ManagedAdapter> list = GetManagedAdapters();
        List<string> items = new List<string>();
        foreach (ManagedAdapter a in list) items.Add(BuildManagedAdapterJson(a));
        WriteStdoutJson("{\"ok\":true,\"adapters\":[" + string.Join(",", items.ToArray()) + "],\"error\":\"\",\"backend\":\"windivert\"}");
        return 0;
    }

    static int ListAdapters()
    {
        if (NpcapAvailable()) return ListNpcapAdapters();
        return ListManagedAdapters();
    }

    static void StdinWatcher()
    {
        try
        {
            while (true)
            {
                string line = Console.In.ReadLine();
                if (line == null) { stopRequested = true; ShutdownActiveBackend(); return; }
                if (line.Trim() == "stop") { stopRequested = true; ShutdownActiveBackend(); return; }
            }
        }
        catch { stopRequested = true; ShutdownActiveBackend(); }
    }

    static void ShutdownActiveBackend()
    {
        IntPtr handle;
        Socket raw;
        lock (activeLock)
        {
            handle = activeDivertHandle;
            raw = activeRawSocket;
        }
        if (handle != IntPtr.Zero)
        {
            try { WinDivertShutdown(handle, WINDIVERT_SHUTDOWN_BOTH); } catch { }
        }
        if (raw != null)
        {
            try { raw.Close(); } catch { }
        }
    }

    static long NowMs()
    {
        return (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
    }

    static bool IsAlbionPort(int port)
    {
        for (int i = 0; i < AlbionPorts.Length; i++)
        {
            if (AlbionPorts[i] == port) return true;
        }
        return false;
    }

    static bool EmitUdpPacket(byte[] data, int caplen, int off, long ms, byte[] lenBuf, byte[] udp, Stream stdout, bool filterPorts, ref long packets)
    {
        if (caplen < off + 20) return false;
        if ((data[off] >> 4) != 4) return false;
        int ihl = (data[off] & 0x0f) * 4;
        if (ihl < 20 || caplen < off + ihl) return false;
        if (data[off + 9] != 17) return false;
        int fragField = (data[off + 6] << 8) | data[off + 7];
        if ((fragField & 0x3fff) != 0) return false;
        int u = off + ihl;
        if (caplen < u + 8) return false;
        int sp = (data[u] << 8) | data[u + 1];
        int dp = (data[u + 2] << 8) | data[u + 3];
        if (filterPorts && !IsAlbionPort(sp) && !IsAlbionPort(dp)) return false;
        int ulen = (data[u + 4] << 8) | data[u + 5];
        if (ulen < 8) return false;
        int plen = ulen - 8;
        int poff = u + 8;
        if (plen <= 0 || poff + plen > caplen) plen = caplen - poff;
        if (plen <= 0 || plen > 65535) return false;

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
        return true;
    }

    static int RunNpcapCapture(string target, string filter, bool silentOpenFailure = false)
    {
        IntPtr alldevs;
        StringBuilder errbuf = new StringBuilder(256);
        if (pcap_findalldevs(out alldevs, errbuf) != 0)
        {
            StatusLine("{\"event\":\"error\",\"code\":\"findalldevs_failed\",\"message\":\"" + JsonEscape(errbuf.ToString()) + "\"}");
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
            StatusLine("{\"event\":\"error\",\"code\":\"adapter_not_found\",\"message\":\"Capture adapter was not found\"}");
            return 4;
        }

        IntPtr handle = pcap_open_live(chosen, 65536, 0, 100, errbuf);
        if (handle == IntPtr.Zero)
        {
            if (silentOpenFailure) return -1;
            StatusLine("{\"event\":\"error\",\"code\":\"open_failed\",\"message\":\"" + JsonEscape(errbuf.ToString()) + "\"}");
            return 5;
        }
        try { pcap_setbuff(handle, 16 * 1024 * 1024); } catch { }
        int linkType = pcap_datalink(handle);
        if (linkType != 1)
        {
            pcap_close(handle);
            StatusLine("{\"event\":\"error\",\"code\":\"unsupported_linktype\",\"message\":\"Unsupported link type " + linkType + "\"}");
            return 6;
        }
        bpf_program fp = new bpf_program();
        if (pcap_compile(handle, ref fp, filter, 1, 0xffffffff) != 0)
        {
            pcap_close(handle);
            StatusLine("{\"event\":\"error\",\"code\":\"filter_failed\",\"message\":\"Could not compile capture filter\"}");
            return 7;
        }
        if (pcap_setfilter(handle, ref fp) != 0)
        {
            pcap_close(handle);
            StatusLine("{\"event\":\"error\",\"code\":\"filter_failed\",\"message\":\"Could not apply capture filter\"}");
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
                EmitUdpPacket(data, caplen, off, ms, lenBuf, udp, stdout, false, ref packets);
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

    static bool IsAdministrator()
    {
        try
        {
            using (WindowsIdentity identity = WindowsIdentity.GetCurrent())
            {
                return new WindowsPrincipal(identity).IsInRole(WindowsBuiltInRole.Administrator);
            }
        }
        catch { return false; }
    }

    static string QuoteArg(string value)
    {
        if (value == null) value = "";
        if (value.Length > 0 && value.IndexOfAny(new char[] { ' ', '\t', '"' }) < 0) return value;
        StringBuilder sb = new StringBuilder();
        sb.Append('"');
        int backslashes = 0;
        for (int i = 0; i < value.Length; i++)
        {
            char c = value[i];
            if (c == '\\')
            {
                backslashes++;
            }
            else if (c == '"')
            {
                sb.Append('\\', backslashes * 2 + 1);
                sb.Append('"');
                backslashes = 0;
            }
            else
            {
                if (backslashes > 0) { sb.Append('\\', backslashes); backslashes = 0; }
                sb.Append(c);
            }
        }
        if (backslashes > 0) sb.Append('\\', backslashes * 2);
        sb.Append('"');
        return sb.ToString();
    }

    static void CopyPipe(NamedPipeServerStream server, Stream dest)
    {
        try
        {
            server.WaitForConnection();
            byte[] buffer = new byte[65536];
            while (true)
            {
                int read = server.Read(buffer, 0, buffer.Length);
                if (read <= 0) break;
                dest.Write(buffer, 0, read);
                dest.Flush();
            }
        }
        catch { }
    }

    static int RunElevatedRelay(string target, string filter)
    {
        string token = Process.GetCurrentProcess().Id + "-" + Guid.NewGuid().ToString("N");
        string outName = "ao-liana-capture-" + token + "-out";
        string errName = "ao-liana-capture-" + token + "-err";
        using (NamedPipeServerStream outServer = new NamedPipeServerStream(outName, PipeDirection.In, 1, PipeTransmissionMode.Byte, PipeOptions.None))
        using (NamedPipeServerStream errServer = new NamedPipeServerStream(errName, PipeDirection.In, 1, PipeTransmissionMode.Byte, PipeOptions.None))
        {
            Stream outDest = OutStream();
            Stream errDest = ErrStream();
            Thread outThread = new Thread(() => CopyPipe(outServer, outDest));
            Thread errThread = new Thread(() => CopyPipe(errServer, errDest));
            outThread.IsBackground = true;
            errThread.IsBackground = true;
            outThread.Start();
            errThread.Start();

            string exe = Process.GetCurrentProcess().MainModule.FileName;
            string workerArgs = "--elevated-worker " + QuoteArg(outName) + " " + QuoteArg(errName) + " " +
                Process.GetCurrentProcess().Id + " " + QuoteArg(target) + " " + QuoteArg(filter);
            ProcessStartInfo psi = new ProcessStartInfo();
            psi.FileName = exe;
            psi.Arguments = workerArgs;
            psi.Verb = "runas";
            psi.UseShellExecute = true;
            psi.WindowStyle = ProcessWindowStyle.Hidden;
            Process child = null;
            try
            {
                child = Process.Start(psi);
            }
            catch (Win32Exception ex)
            {
                if (ex.NativeErrorCode == 1223)
                    ErrorLine("capture_elevation_denied", "Administrator permission was not granted");
                else
                    ErrorLine("capture_elevation_failed", ex.Message);
                return 11;
            }
            if (child == null)
            {
                ErrorLine("capture_elevation_failed", "Could not start elevated capture helper");
                return 11;
            }
            child.WaitForExit();
            outThread.Join(2000);
            errThread.Join(2000);
            return child.ExitCode;
        }
    }

    static void StartParentWatch(int parentPid)
    {
        Thread watch = new Thread(() =>
        {
            while (!stopRequested)
            {
                Thread.Sleep(500);
                try
                {
                    Process parent = Process.GetProcessById(parentPid);
                    if (parent.HasExited) { stopRequested = true; ShutdownActiveBackend(); return; }
                }
                catch
                {
                    stopRequested = true;
                    ShutdownActiveBackend();
                    return;
                }
            }
        });
        watch.IsBackground = true;
        watch.Start();
    }

    static int RunElevatedWorker(string[] args)
    {
        if (args.Length < 6)
        {
            Console.Error.WriteLine("{\"event\":\"error\",\"code\":\"bad_args\",\"message\":\"Invalid elevated worker args\"}");
            return 1;
        }
        string outName = args[1];
        string errName = args[2];
        int parentPid;
        if (!int.TryParse(args[3], out parentPid)) return 1;
        string target = args[4];
        string filter = args[5];
        try
        {
            NamedPipeClientStream outClient = new NamedPipeClientStream(".", outName, PipeDirection.Out);
            NamedPipeClientStream errClient = new NamedPipeClientStream(".", errName, PipeDirection.Out);
            outClient.Connect(20000);
            errClient.Connect(20000);
            stdoutStream = outClient;
            stderrStream = errClient;
        }
        catch (Exception ex)
        {
            try { Console.Error.WriteLine("{\"event\":\"error\",\"code\":\"capture_elevation_failed\",\"message\":\"" + JsonEscape(ex.Message) + "\"}"); } catch { }
            return 12;
        }
        StartParentWatch(parentPid);
        return RunPrivilegedBackend(target, filter);
    }

    static int RunFallbackCapture(string target, string filter)
    {
        if (!IsAdministrator()) return RunElevatedRelay(target, filter);
        return RunPrivilegedBackend(target, filter);
    }

    static int RunPrivilegedBackend(string target, string filter)
    {
        string divertError = "";
        int divertCode = 0;
        if (TryWinDivertCapture(target, out divertCode, out divertError)) return 0;
        string rawError = "";
        if (TryRawSocketCapture(target, out rawError)) return 0;
        string code = (divertCode == ERROR_ACCESS_DENIED || rawError.IndexOf("denied", StringComparison.OrdinalIgnoreCase) >= 0)
            ? "capture_elevation_denied" : "capture_fallback_failed";
        ErrorLine(code, "WinDivert: " + (divertError.Length > 0 ? divertError : "unavailable") + "; raw socket: " + (rawError.Length > 0 ? rawError : "unavailable"));
        return 13;
    }

    static string WinDivertAlbionFilter()
    {
        StringBuilder sb = new StringBuilder("udp and (");
        for (int i = 0; i < AlbionPorts.Length; i++)
        {
            if (i > 0) sb.Append(" or ");
            sb.Append("udp.SrcPort == ").Append(AlbionPorts[i]).Append(" or udp.DstPort == ").Append(AlbionPorts[i]);
        }
        sb.Append(")");
        return sb.ToString();
    }

    static bool TryWinDivertCapture(string target, out int openError, out string errorText)
    {
        openError = 0;
        errorText = "";
        string dir = Path.GetDirectoryName(Process.GetCurrentProcess().MainModule.FileName);
        string dll = Path.Combine(dir, "WinDivert.dll");
        string sys = Path.Combine(dir, "WinDivert64.sys");
        if (!File.Exists(dll) || !File.Exists(sys))
        {
            errorText = "WinDivert files are missing";
            return false;
        }
        IntPtr handle;
        try
        {
            handle = WinDivertOpen(WinDivertAlbionFilter(), WINDIVERT_LAYER_NETWORK, 0, WINDIVERT_FLAG_SNIFF | WINDIVERT_FLAG_RECV_ONLY);
        }
        catch (DllNotFoundException) { errorText = "WinDivert library not found"; return false; }
        catch (BadImageFormatException) { errorText = "WinDivert library architecture mismatch"; return false; }
        catch (EntryPointNotFoundException) { errorText = "WinDivert library is incompatible"; return false; }
        if (handle == IntPtr.Zero || handle == new IntPtr(-1))
        {
            openError = Marshal.GetLastWin32Error();
            errorText = "WinDivertOpen failed (" + openError + "): " + new Win32Exception(openError).Message;
            return false;
        }
        lock (activeLock) activeDivertHandle = handle;
        StatusLine("{\"event\":\"ready\",\"adapter\":\"" + JsonEscape(target) + "\",\"backend\":\"windivert\"}");
        Stream stdout = OutStream();
        byte[] pkt = new byte[65536];
        byte[] addr = new byte[128];
        byte[] lenBuf = new byte[4];
        byte[] udp = new byte[65536 + 12];
        long packets = 0;
        try
        {
            while (!stopRequested)
            {
                uint recvLen;
                bool ok = WinDivertRecv(handle, pkt, (uint)pkt.Length, out recvLen, addr);
                if (!ok)
                {
                    int err = Marshal.GetLastWin32Error();
                    if (stopRequested || err == ERROR_NO_DATA || err == ERROR_OPERATION_ABORTED) break;
                    if (err == ERROR_INSUFFICIENT_BUFFER) continue;
                    ErrorLine("capture_failed", "WinDivertRecv failed (" + err + "): " + new Win32Exception(err).Message);
                    break;
                }
                if (recvLen < 20) continue;
                EmitUdpPacket(pkt, (int)recvLen, 0, NowMs(), lenBuf, udp, stdout, true, ref packets);
            }
        }
        catch (Exception ex)
        {
            ErrorLine("capture_failed", ex.Message);
        }
        finally
        {
            lock (activeLock) { if (activeDivertHandle == handle) activeDivertHandle = IntPtr.Zero; }
            try { WinDivertClose(handle); } catch { }
        }
        StatusLine("{\"event\":\"stopped\",\"packets\":" + packets + ",\"backend\":\"windivert\"}");
        return true;
    }

    static ManagedAdapter PickManagedAdapter(string target)
    {
        List<ManagedAdapter> list = GetManagedAdapters();
        ManagedAdapter chosen = null;
        for (int i = 0; i < list.Count; i++)
        {
            ManagedAdapter a = list[i];
            if (a.Name == target || a.Description == target || i.ToString() == target)
            {
                chosen = a;
                break;
            }
        }
        if (chosen != null && chosen.Up && !chosen.Loopback && chosen.PrimaryIPv4 != null) return chosen;

        ManagedAdapter best = null;
        int bestScore = int.MinValue;
        foreach (ManagedAdapter a in list)
        {
            if (a.Loopback || !a.Up || a.PrimaryIPv4 == null) continue;
            string desc = a.Description ?? "";
            int score = 0;
            if (a.Wireless) score += 20;
            if (desc.IndexOf("wi-fi", StringComparison.OrdinalIgnoreCase) >= 0 ||
                desc.IndexOf("wifi", StringComparison.OrdinalIgnoreCase) >= 0 ||
                desc.IndexOf("wireless", StringComparison.OrdinalIgnoreCase) >= 0) score += 30;
            if (desc.IndexOf("ethernet", StringComparison.OrdinalIgnoreCase) >= 0 ||
                desc.IndexOf("gbe", StringComparison.OrdinalIgnoreCase) >= 0) score += 10;
            score += 15;
            if (desc.IndexOf("wan miniport", StringComparison.OrdinalIgnoreCase) >= 0) score -= 100;
            if (desc.IndexOf("bluetooth", StringComparison.OrdinalIgnoreCase) >= 0) score -= 80;
            if (desc.IndexOf("virtual", StringComparison.OrdinalIgnoreCase) >= 0 ||
                desc.IndexOf("vpn", StringComparison.OrdinalIgnoreCase) >= 0 ||
                desc.IndexOf("tap", StringComparison.OrdinalIgnoreCase) >= 0 ||
                desc.IndexOf("tun", StringComparison.OrdinalIgnoreCase) >= 0 ||
                desc.IndexOf("hyper-v", StringComparison.OrdinalIgnoreCase) >= 0 ||
                desc.IndexOf("vmware", StringComparison.OrdinalIgnoreCase) >= 0 ||
                desc.IndexOf("virtualbox", StringComparison.OrdinalIgnoreCase) >= 0 ||
                desc.IndexOf("radmin", StringComparison.OrdinalIgnoreCase) >= 0 ||
                desc.IndexOf("wintun", StringComparison.OrdinalIgnoreCase) >= 0) score -= 60;
            if (score > bestScore) { bestScore = score; best = a; }
        }
        return best;
    }

    static bool TryRawSocketCapture(string target, out string errorText)
    {
        errorText = "";
        ManagedAdapter adapter = PickManagedAdapter(target);
        if (adapter == null || string.IsNullOrEmpty(adapter.PrimaryIPv4))
        {
            errorText = "No active IPv4 network interface";
            return false;
        }
        IPAddress ip;
        if (!IPAddress.TryParse(adapter.PrimaryIPv4, out ip))
        {
            errorText = "Invalid IPv4 address";
            return false;
        }
        Socket socket = null;
        string lastError = "";
        ProtocolType[] protocols = new ProtocolType[] { ProtocolType.IP, ProtocolType.Udp };
        foreach (ProtocolType protocol in protocols)
        {
            Socket candidate = null;
            try
            {
                candidate = new Socket(AddressFamily.InterNetwork, SocketType.Raw, protocol);
                candidate.Bind(new IPEndPoint(ip, 0));
                candidate.IOControl(SIO_RCVALL, new byte[] { 1, 0, 0, 0 }, null);
                socket = candidate;
                break;
            }
            catch (Exception ex)
            {
                lastError = ex.Message;
                try { if (candidate != null) candidate.Close(); } catch { }
            }
        }
        if (socket == null)
        {
            errorText = lastError.Length > 0 ? lastError : "Could not open raw socket";
            return false;
        }
        socket.ReceiveTimeout = 500;
        lock (activeLock) activeRawSocket = socket;
        StatusLine("{\"event\":\"ready\",\"adapter\":\"" + JsonEscape(adapter.Description) + "\",\"backend\":\"raw_socket\"}");
        Stream stdout = OutStream();
        byte[] pkt = new byte[65536];
        byte[] lenBuf = new byte[4];
        byte[] udp = new byte[65536 + 12];
        long packets = 0;
        try
        {
            while (!stopRequested)
            {
                int n;
                try
                {
                    n = socket.Receive(pkt);
                }
                catch (ObjectDisposedException)
                {
                    if (stopRequested) break;
                    throw;
                }
                catch (SocketException ex)
                {
                    if (ex.SocketErrorCode == SocketError.TimedOut || ex.SocketErrorCode == SocketError.WouldBlock || ex.SocketErrorCode == SocketError.Interrupted) continue;
                    if (stopRequested || ex.SocketErrorCode == SocketError.OperationAborted) break;
                    ErrorLine("capture_failed", "Raw socket receive failed: " + ex.Message);
                    break;
                }
                if (n < 20) continue;
                EmitUdpPacket(pkt, n, 0, NowMs(), lenBuf, udp, stdout, true, ref packets);
            }
        }
        catch (Exception ex)
        {
            ErrorLine("capture_failed", ex.Message);
        }
        finally
        {
            lock (activeLock) { if (activeRawSocket == socket) activeRawSocket = null; }
            try { socket.Close(); } catch { }
        }
        StatusLine("{\"event\":\"stopped\",\"packets\":" + packets + ",\"backend\":\"raw_socket\"}");
        return true;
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
                if (NpcapAvailable())
                {
                    int npcapCode = RunNpcapCapture(target, filter, true);
                    if (npcapCode != -1) return npcapCode;
                }
                return RunFallbackCapture(target, filter);
            }
            if (args.Length >= 1 && args[0] == "--elevated-worker")
            {
                return RunElevatedWorker(args);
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
