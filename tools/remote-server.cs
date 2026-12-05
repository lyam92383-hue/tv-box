// TV Box — serveur de télécommande (téléphone → TV Box), sans dépendance.
// - Page télécommande : http://<IP du PC>:<port>/?k=<code>   (sur le même Wi-Fi)
// - WebSocket téléphone : /ws?k=<code>       (le code secret est obligatoire)
// - WebSocket extension : /ext               (uniquement depuis ce PC)
// - Infos pour le QR code : /info            (uniquement depuis ce PC)
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

class RemoteServer
{
    public int Port;
    public string Token;
    readonly string root;
    TcpListener listener;
    readonly List<WsClient> clients = new List<WsClient>();

    class WsClient
    {
        public NetworkStream S;
        public bool IsExt;
        public readonly object W = new object();
    }

    public RemoteServer(string root, string token) { this.root = root; Token = token; }

    // ---------- Extinction du PC (minuterie de sommeil) ----------
    public bool DryRun;            // test : écrit dans un journal au lieu d'éteindre
    long shutdownAt;               // heure prévue (ms depuis 1970), 0 = rien de prévu
    readonly object powerLock = new object();

    static long NowMs() { return (long)(DateTime.UtcNow - new DateTime(1970, 1, 1)).TotalMilliseconds; }

    void RunShutdown(string args)
    {
        if (DryRun)
        {
            try { File.AppendAllText(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TVBox\\power-test.log"), DateTime.Now.ToString("HH:mm:ss") + " shutdown " + args + "\r\n"); } catch { }
            return;
        }
        try
        {
            var psi = new System.Diagnostics.ProcessStartInfo("shutdown.exe", args) { UseShellExecute = false, CreateNoWindow = true };
            using (var p = System.Diagnostics.Process.Start(psi)) p.WaitForExit(5000);
        }
        catch { }
    }

    /// action : "shutdown" (minutes = délai, 1 par défaut) ou "cancel"
    public void Power(string action, int minutes)
    {
        lock (powerLock)
        {
            if (shutdownAt != 0) { RunShutdown("/a"); shutdownAt = 0; }
            if (action == "shutdown")
            {
                int secs = Math.Max(30, Math.Min(12 * 3600, minutes * 60));
                RunShutdown("/s /t " + secs + " /c \"TV Box : extinction du PC\"");
                shutdownAt = NowMs() + secs * 1000L;
            }
        }
        Broadcast(null, PowerState());
    }

    string PowerState()
    {
        long at = shutdownAt;
        if (at != 0 && at < NowMs()) at = 0;
        return "{\"t\":\"power\",\"at\":" + at + ",\"now\":" + NowMs() + "}";
    }

    static int JsonInt(string json, string key, int def)
    {
        var m = System.Text.RegularExpressions.Regex.Match(json, "\"" + key + "\"\\s*:\\s*(\\d+)");
        return m.Success ? int.Parse(m.Groups[1].Value) : def;
    }
    static string JsonStr(string json, string key)
    {
        var m = System.Text.RegularExpressions.Regex.Match(json, "\"" + key + "\"\\s*:\\s*\"([a-z]+)\"");
        return m.Success ? m.Groups[1].Value : null;
    }

    public bool Start()
    {
        for (int p = 8765; p <= 8769; p++)
        {
            try { listener = new TcpListener(IPAddress.Any, p); listener.Start(); Port = p; break; }
            catch { listener = null; }
        }
        if (listener == null) return false;
        new Thread(AcceptLoop) { IsBackground = true }.Start();
        new Thread(() => { while (true) { Thread.Sleep(20000); Broadcast(null, "{\"t\":\"ping\"}"); } }) { IsBackground = true }.Start();
        return true;
    }

    void AcceptLoop()
    {
        while (true)
        {
            try { var c = listener.AcceptTcpClient(); ThreadPool.QueueUserWorkItem(_ => Handle(c)); }
            catch { Thread.Sleep(200); }
        }
    }

    public static string LanIp()
    {
        string best = null; int bestScore = -1;
        foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
        {
            if (ni.OperationalStatus != OperationalStatus.Up || ni.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
            string desc = (ni.Description + " " + ni.Name).ToLowerInvariant();
            if (new[] { "virtual", "vmware", "vbox", "hyper-v", "vethernet", "loopback", "bluetooth", "tap-", "wsl", "tailscale", "zerotier" }.Any(desc.Contains)) continue;
            var props = ni.GetIPProperties();
            bool gw = props.GatewayAddresses.Any(g => g.Address.AddressFamily == AddressFamily.InterNetwork && !g.Address.Equals(IPAddress.Any));
            foreach (var ua in props.UnicastAddresses)
            {
                if (ua.Address.AddressFamily != AddressFamily.InterNetwork) continue;
                string ip = ua.Address.ToString();
                if (ip.StartsWith("169.254.")) continue;
                int score = (gw ? 10 : 0) + (ni.NetworkInterfaceType == NetworkInterfaceType.Wireless80211 ? 2 : 0) +
                            (ni.NetworkInterfaceType == NetworkInterfaceType.Ethernet ? 1 : 0) +
                            (ip.StartsWith("192.168.") || ip.StartsWith("10.") || ip.StartsWith("172.") ? 3 : 0);
                if (score > bestScore) { bestScore = score; best = ip; }
            }
        }
        return best ?? "127.0.0.1";
    }

    static bool IsLocal(TcpClient c)
    {
        var a = ((IPEndPoint)c.Client.RemoteEndPoint).Address;
        if (a.IsIPv4MappedToIPv6) a = a.MapToIPv4();
        return IPAddress.IsLoopback(a);
    }

    void Handle(TcpClient c)
    {
        c.NoDelay = true;
        NetworkStream s = null;
        try
        {
            s = c.GetStream();
            s.ReadTimeout = 15000;
            string head = ReadHead(s);
            if (head == null) return;
            var lines = head.Split(new[] { "\r\n" }, StringSplitOptions.None);
            var first = lines[0].Split(' ');
            if (first.Length < 2) return;
            string target = first[1];
            var headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            foreach (var l in lines.Skip(1)) { int i = l.IndexOf(':'); if (i > 0) headers[l.Substring(0, i).Trim()] = l.Substring(i + 1).Trim(); }
            string path = target.Split('?')[0];
            string k = Query(target, "k");
            bool local = IsLocal(c);
            bool tokenOk = k != null && k == Token;
            string upgrade;
            headers.TryGetValue("Upgrade", out upgrade);

            if (upgrade != null && upgrade.Equals("websocket", StringComparison.OrdinalIgnoreCase))
            {
                bool isExt = path == "/ext" && local;
                if (!isExt && !(path == "/ws" && tokenOk)) { Send(s, 403, "text/plain", Encoding.UTF8.GetBytes("Code invalide")); return; }
                string key = headers.ContainsKey("Sec-WebSocket-Key") ? headers["Sec-WebSocket-Key"] : "";
                string accept = Convert.ToBase64String(SHA1.Create().ComputeHash(Encoding.ASCII.GetBytes(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")));
                var resp = Encoding.ASCII.GetBytes("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n");
                s.Write(resp, 0, resp.Length);
                s.ReadTimeout = Timeout.Infinite;
                var ws = new WsClient { S = s, IsExt = isExt };
                lock (clients) clients.Add(ws);
                AnnounceState();
                try { WsLoop(ws); }
                finally { lock (clients) clients.Remove(ws); AnnounceState(); }
                return;
            }

            if (path == "/info" && local)
            {
                string url = "http://" + LanIp() + ":" + Port + "/?k=" + Token;
                int phones, tvs; Counts(out phones, out tvs);
                long at = shutdownAt;
                Send(s, 200, "application/json", Encoding.UTF8.GetBytes("{\"url\":\"" + url + "\",\"code\":\"" + Token + "\",\"phones\":" + phones +
                    ",\"shutdownAt\":" + at + ",\"now\":" + NowMs() + "}"), true);
                return;
            }
            // Extinction demandée par l'écran d'accueil (ce PC + code secret + POST uniquement)
            if (path == "/power" && local && tokenOk && first[0] == "POST")
            {
                string a = Query(target, "a");
                int min; if (!int.TryParse(Query(target, "min") ?? "1", out min)) min = 1;
                if (a == "shutdown" || a == "cancel") Power(a, min);
                Send(s, 200, "application/json", Encoding.UTF8.GetBytes(PowerState()));
                return;
            }
            if (path == "/" || path == "/remote")
            {
                if (!tokenOk)
                {
                    Send(s, 403, "text/html; charset=utf-8", Encoding.UTF8.GetBytes(
                        "<!doctype html><meta name=viewport content='width=device-width'><body style='background:#000;color:#fff;font:18px system-ui;padding:40px;text-align:center'>" +
                        "<h2>Code invalide</h2><p>Rescanne le QR code affiché sur TV Box<br>(Options → Télécommande).</p>"));
                    return;
                }
                string file = Path.Combine(root, "remote\\remote.html");
                Send(s, 200, "text/html; charset=utf-8", File.ReadAllBytes(file));
                return;
            }
            if (path == "/icon.png") { Send(s, 200, "image/png", File.ReadAllBytes(Path.Combine(root, "extension\\icons\\icon128.png"))); return; }
            if (path == "/manifest.json" && tokenOk)
            {
                string m = "{\"name\":\"TV Box Télécommande\",\"short_name\":\"Télécommande\",\"start_url\":\"/?k=" + Token + "\",\"display\":\"standalone\",\"background_color\":\"#000000\",\"theme_color\":\"#000000\",\"icons\":[{\"src\":\"/icon.png\",\"sizes\":\"128x128\",\"type\":\"image/png\"}]}";
                Send(s, 200, "application/manifest+json", Encoding.UTF8.GetBytes(m));
                return;
            }
            Send(s, 404, "text/plain", Encoding.UTF8.GetBytes("Introuvable"));
        }
        catch { }
        finally { try { c.Close(); } catch { } }
    }

    static string Query(string target, string name)
    {
        int q = target.IndexOf('?');
        if (q < 0) return null;
        foreach (var part in target.Substring(q + 1).Split('&'))
        {
            var kv = part.Split(new[] { '=' }, 2);
            if (kv[0] == name) return kv.Length > 1 ? Uri.UnescapeDataString(kv[1]) : "";
        }
        return null;
    }

    static string ReadHead(NetworkStream s)
    {
        var buf = new List<byte>();
        int b;
        while ((b = s.ReadByte()) >= 0)
        {
            buf.Add((byte)b);
            int n = buf.Count;
            if (n >= 4 && buf[n - 4] == 13 && buf[n - 3] == 10 && buf[n - 2] == 13 && buf[n - 1] == 10) return Encoding.ASCII.GetString(buf.ToArray());
            if (n > 16384) return null;
        }
        return null;
    }

    static void Send(NetworkStream s, int code, string type, byte[] body, bool noStore = false)
    {
        string status = code == 200 ? "OK" : code == 403 ? "Forbidden" : "Not Found";
        var h = Encoding.ASCII.GetBytes("HTTP/1.1 " + code + " " + status + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.Length +
            "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n");
        s.Write(h, 0, h.Length);
        s.Write(body, 0, body.Length);
    }

    void Counts(out int phones, out int tvs)
    {
        lock (clients) { phones = clients.Count(x => !x.IsExt); tvs = clients.Count(x => x.IsExt); }
    }

    void AnnounceState()
    {
        int phones, tvs; Counts(out phones, out tvs);
        Broadcast(true, "{\"t\":\"phones\",\"n\":" + phones + "}");
        Broadcast(false, "{\"t\":\"tv\",\"on\":" + (tvs > 0 ? "true" : "false") + "}");
        Broadcast(null, PowerState());
    }

    /// toExt: true = vers l'extension, false = vers les téléphones, null = tout le monde
    void Broadcast(bool? toExt, string text)
    {
        WsClient[] list;
        lock (clients) list = clients.ToArray();
        foreach (var c in list) if (toExt == null || c.IsExt == toExt.Value) WriteFrame(c, 1, Encoding.UTF8.GetBytes(text));
    }

    static void WriteFrame(WsClient c, int opcode, byte[] payload)
    {
        try
        {
            var ms = new MemoryStream();
            ms.WriteByte((byte)(0x80 | opcode));
            if (payload.Length < 126) ms.WriteByte((byte)payload.Length);
            else if (payload.Length < 65536) { ms.WriteByte(126); ms.WriteByte((byte)(payload.Length >> 8)); ms.WriteByte((byte)payload.Length); }
            else { ms.WriteByte(127); for (int i = 7; i >= 0; i--) ms.WriteByte((byte)((long)payload.Length >> (8 * i))); }
            ms.Write(payload, 0, payload.Length);
            var bytes = ms.ToArray();
            lock (c.W) c.S.Write(bytes, 0, bytes.Length);
        }
        catch { }
    }

    static byte[] ReadExact(NetworkStream s, int n)
    {
        var b = new byte[n]; int off = 0;
        while (off < n) { int r = s.Read(b, off, n - off); if (r <= 0) throw new IOException("fermé"); off += r; }
        return b;
    }

    void WsLoop(WsClient c)
    {
        var s = c.S;
        while (true)
        {
            var h = ReadExact(s, 2);
            int opcode = h[0] & 0x0F;
            bool masked = (h[1] & 0x80) != 0;
            long len = h[1] & 0x7F;
            if (len == 126) { var e = ReadExact(s, 2); len = (e[0] << 8) | e[1]; }
            else if (len == 127) { var e = ReadExact(s, 8); len = 0; for (int i = 0; i < 8; i++) len = (len << 8) | e[i]; }
            if (len > 65536) return;
            byte[] mask = masked ? ReadExact(s, 4) : null;
            var data = ReadExact(s, (int)len);
            if (masked) for (int i = 0; i < data.Length; i++) data[i] ^= mask[i % 4];
            if (opcode == 8) { WriteFrame(c, 8, new byte[0]); return; }
            if (opcode == 9) { WriteFrame(c, 10, data); continue; }
            if (opcode != 1) continue;
            string text = Encoding.UTF8.GetString(data);
            if (text.Length > 4000) continue;
            // Le téléphone (déjà authentifié par son code) peut programmer / annuler l'extinction
            if (text.Contains("\"t\":\"power\""))
            {
                string a = JsonStr(text, "a");
                if (a == "shutdown" || a == "cancel") Power(a, JsonInt(text, "min", 1));
                else if (a == "state") WriteFrame(c, 1, Encoding.UTF8.GetBytes(PowerState()));
                continue;
            }
            // Téléphone → extension ; extension → téléphones
            Broadcast(!c.IsExt, text);
        }
    }
}
