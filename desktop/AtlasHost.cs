using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal static class Program
{
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindow(string className, string windowName);
    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr window, int command);
    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr window);

    [STAThread]
    private static void Main()
    {
        bool created;
        using (var instance = new Mutex(true, "Local\\AvalonAtlasDesktop", out created))
        {
            if (!created)
            {
                IntPtr window = FindWindow(null, "AO Liana");
                if (window != IntPtr.Zero) { ShowWindow(window, 9); SetForegroundWindow(window); }
                try
                {
                    var request = System.Net.WebRequest.Create("http://127.0.0.1:4179/api/sync/refresh");
                    request.Timeout = 1500;
                    using (var response = request.GetResponse()) { }
                }
                catch { }
                return;
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new AtlasWindow());
        }
    }
}

internal sealed class AtlasWindow : Form
{
    private readonly WebView2 web;
    private readonly Label status;
    private Process server;
    private bool closing;
    private const int Port = 4179;

    public AtlasWindow()
    {
        Text = "AO Liana";
        MinimumSize = new Size(800, 560);
        StartPosition = FormStartPosition.CenterScreen;
        WindowState = FormWindowState.Normal;
        Rectangle area = Screen.PrimaryScreen.WorkingArea;
        Width = Math.Max(MinimumSize.Width, Math.Min(area.Width - 160, (int)(area.Width * 0.82)));
        Height = Math.Max(MinimumSize.Height, Math.Min(area.Height - 160, (int)(area.Height * 0.86)));
        BackColor = Color.FromArgb(13, 17, 23);
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
        status = new Label { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter,
            ForeColor = Color.FromArgb(201, 209, 217), Text = "Запуск AO Liana…" };
        web = new WebView2 { Dock = DockStyle.Fill, Visible = false };
        Controls.Add(web);
        Controls.Add(status);
        Shown += async delegate { await InitializeAsync(); };
        FormClosing += delegate { closing = true; StopServer(); };
    }

    private async Task InitializeAsync()
    {
        try
        {
            await StartServerAsync();
            if (closing) return;
            string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AvalonAtlas", "WebView2");
            Directory.CreateDirectory(profile);
            CoreWebView2Environment environment = await CoreWebView2Environment.CreateAsync(null, profile);
            await web.EnsureCoreWebView2Async(environment);
            if (closing) return;
            web.Source = new Uri("http://127.0.0.1:" + Port + "/");
            status.Visible = false;
            web.Visible = true;
            web.BringToFront();
        }
        catch (Exception ex)
        {
            if (closing) return;
            StopServer();
            status.Text = "Не удалось запустить AO Liana.\n" + ex.Message;
            status.Visible = true;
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
        start.EnvironmentVariables["PORT"] = Port.ToString();
        var ready = new TaskCompletionSource<bool>();
        var errors = new StringBuilder();
        server = new Process { StartInfo = start, EnableRaisingEvents = true };
        server.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e)
        {
            if (e.Data != null && e.Data.Contains("AO Liana: http://")) ready.TrySetResult(true);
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

    private void StopServer()
    {
        if (server == null) return;
        try { if (!server.HasExited) server.Kill(); } catch { }
        try { server.Dispose(); } catch { }
        server = null;
    }
}
