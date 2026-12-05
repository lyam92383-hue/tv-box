// TV Box — petit lanceur Windows (TV Box.exe).
// Ouvre l'interface TV en plein écran dans un profil dédié du premier navigateur compatible trouvé
// (Edge, Opera, Opera GX, Chrome, Brave). DuckDuckGo n'accepte pas les extensions, il ne peut pas servir.
using System;
using System.Diagnostics;
using System.IO;
using System.Text.RegularExpressions;
using System.Windows.Forms;

static class TVBoxLauncher
{
    const string ExtId = "ndbgbnelkhdkejpmaedmbnlmmpgeikfo";

    [STAThread]
    static void Main(string[] argv)
    {
        string root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
        string ext = Path.Combine(root, "extension");
        string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

        // Serveur de télécommande (un seul à la fois, il reste actif tant que TV Box est ouvert)
        bool firstInstance;
        var mutex = new System.Threading.Mutex(true, "TVBox.RemoteServer", out firstInstance);
        RemoteServer server = null;
        if (firstInstance)
        {
            server = new RemoteServer(root, RemoteToken(local));
            server.DryRun = Array.IndexOf(argv, "--dry-run") >= 0;
            if (!server.Start()) server = null;
        }
        if (argv.Length > 0 && argv[0] == "--server-only")
        {
            if (server != null) System.Threading.Thread.Sleep(System.Threading.Timeout.Infinite);
            return;
        }

        string name;
        string browser = FindBrowser(out name);
        if (browser == null)
        {
            MessageBox.Show("Aucun navigateur compatible trouvé.\nInstalle Opera, Microsoft Edge ou Google Chrome, puis relance TV Box.\n\n(DuckDuckGo ne peut pas faire tourner TV Box : il n'accepte pas les extensions.)",
                "TV Box", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return;
        }
        if (!Directory.Exists(ext))
        {
            MessageBox.Show("Le dossier « extension » est introuvable à côté de TV Box.exe.\n(" + ext + ")", "TV Box", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return;
        }

        // Un profil séparé par navigateur (les profils ne sont pas compatibles entre eux)
        string prof = Path.Combine(local, name == "Edge" ? "TVBox\\Profil" : "TVBox\\Profil-" + name);
        Directory.CreateDirectory(prof);

        // Edge : il faut le mode développeur dans le profil pour garder l'extension active (première fois seulement)
        if (name == "Edge" && !File.Exists(Path.Combine(prof, "Default\\Secure Preferences")))
        {
            string install = Path.Combine(root, "tools\\install.ps1");
            if (File.Exists(install))
            {
                var psi = new ProcessStartInfo("powershell.exe",
                    "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"" + install + "\" -NoShortcuts")
                { UseShellExecute = false, CreateNoWindow = true };
                try { using (var p = Process.Start(psi)) { p.WaitForExit(90000); } } catch { }
            }
        }

        // Après une mise à jour de TV Box, on vide le cache des « service workers » pour que le nouveau code soit pris
        try
        {
            string manifest = File.ReadAllText(Path.Combine(ext, "manifest.json"));
            Match m = Regex.Match(manifest, "\"version\"\\s*:\\s*\"([^\"]+)\"");
            string version = m.Success ? m.Groups[1].Value : "?";
            string marker = Path.Combine(prof, "tvbox-version.txt");
            string previous = File.Exists(marker) ? File.ReadAllText(marker).Trim() : "";
            if (previous != version && !IsRunning(prof))
            {
                string sw = Path.Combine(prof, "Default\\Service Worker");
                if (Directory.Exists(sw)) Directory.Delete(sw, true);
                File.WriteAllText(marker, version);
            }
        }
        catch { }

        string args =
            "--user-data-dir=\"" + prof + "\" --load-extension=\"" + ext + "\" --start-fullscreen " +
            "--no-first-run --no-default-browser-check --silent-debugger-extension-api " +
            "--autoplay-policy=no-user-gesture-required --hide-crash-restore-bubble " +
            "chrome-extension://" + ExtId + "/home.html";
        try { Process.Start(new ProcessStartInfo(browser, args) { UseShellExecute = false }); }
        catch (Exception e) { MessageBox.Show("Impossible de lancer TV Box :\n" + e.Message, "TV Box", MessageBoxButtons.OK, MessageBoxIcon.Error); return; }

        // On garde la télécommande active tant que la fenêtre TV Box est ouverte
        if (server != null)
        {
            System.Threading.Thread.Sleep(20000);
            int closedChecks = 0;
            while (closedChecks < 3)
            {
                System.Threading.Thread.Sleep(5000);
                closedChecks = IsRunning(prof) ? 0 : closedChecks + 1;
            }
        }
        GC.KeepAlive(mutex);
    }

    static string RemoteToken(string local)
    {
        string f = Path.Combine(local, "TVBox\\remote-code.txt");
        try
        {
            if (File.Exists(f)) { string t = File.ReadAllText(f).Trim(); if (t.Length >= 6) return t; }
            const string chars = "abcdefghjkmnpqrstuvwxyz23456789";
            var rng = new System.Security.Cryptography.RNGCryptoServiceProvider();
            var b = new byte[10]; rng.GetBytes(b);
            var sb = new System.Text.StringBuilder();
            foreach (var x in b) sb.Append(chars[x % chars.Length]);
            Directory.CreateDirectory(Path.GetDirectoryName(f));
            File.WriteAllText(f, sb.ToString());
            return sb.ToString();
        }
        catch { return "tvbox" + Environment.TickCount; }
    }

    static bool IsRunning(string prof)
    {
        // Un processus du navigateur utilise-t-il ce profil ? (Opera ne crée pas de fichier « lockfile »)
        try
        {
            using (var q = new System.Management.ManagementObjectSearcher(
                "SELECT CommandLine FROM Win32_Process WHERE Name='opera.exe' OR Name='msedge.exe' OR Name='chrome.exe' OR Name='brave.exe'"))
            {
                foreach (System.Management.ManagementObject p in q.Get())
                {
                    string cmd = p["CommandLine"] as string;
                    if (cmd != null && cmd.IndexOf(prof, StringComparison.OrdinalIgnoreCase) >= 0) return true;
                }
            }
            return false;
        }
        catch { return true; }
    }

    static string FindBrowser(out string name)
    {
        string pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
        string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        string[][] candidates = {
            new[] { "Edge",   Path.Combine(pf86, "Microsoft\\Edge\\Application\\msedge.exe") },
            new[] { "Edge",   Path.Combine(pf, "Microsoft\\Edge\\Application\\msedge.exe") },
            new[] { "Opera",  Path.Combine(local, "Programs\\Opera\\opera.exe") },
            new[] { "Opera",  Path.Combine(pf, "Opera\\opera.exe") },
            new[] { "OperaGX", Path.Combine(local, "Programs\\Opera GX\\opera.exe") },
            new[] { "Chrome", Path.Combine(pf, "Google\\Chrome\\Application\\chrome.exe") },
            new[] { "Chrome", Path.Combine(pf86, "Google\\Chrome\\Application\\chrome.exe") },
            new[] { "Chrome", Path.Combine(local, "Google\\Chrome\\Application\\chrome.exe") },
            new[] { "Brave",  Path.Combine(pf, "BraveSoftware\\Brave-Browser\\Application\\brave.exe") },
            new[] { "Brave",  Path.Combine(local, "BraveSoftware\\Brave-Browser\\Application\\brave.exe") }
        };
        foreach (var c in candidates)
            if (File.Exists(c[1])) { name = c[0]; return c[1]; }
        name = null;
        return null;
    }
}
