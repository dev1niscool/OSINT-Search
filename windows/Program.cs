using System.Diagnostics;
using System.Net;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace SourceTrace;

internal static class Program
{
    [STAThread]
    static int Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        bool smoke = args.Length == 1 && args[0] == "--smoke-test";
        using var form = new MainWindow(smoke);
        Application.Run(form);
        return form.ExitCode;
    }
}

internal sealed class MainWindow : Form
{
    const string Origin = "https://app.sourcetrace.invalid";
    const string Home = Origin + "/index.html";
    const int MaxBody = 1024 * 1024;
    readonly WebView2 browser = new() { Dock = DockStyle.Fill };
    readonly HttpClient client = new(new HttpClientHandler {
        AllowAutoRedirect = false, UseCookies = false, UseDefaultCredentials = false
    });
    readonly Dictionary<string, string> resources;
    readonly CancellationTokenSource lifetime = new();
    readonly bool smoke;
    internal int ExitCode { get; private set; }

    public MainWindow(bool smoke)
    {
        this.smoke = smoke;
        Text = "Source Trace";
        MinimumSize = new Size(420, 540);
        Size = new Size(1120, 780);
        StartPosition = FormStartPosition.CenterScreen;
        Controls.Add(browser);
        var assembly = Assembly.GetExecutingAssembly();
        resources = assembly.GetManifestResourceNames()
            .Where(name => name.StartsWith("web/", StringComparison.Ordinal))
            .ToDictionary(name => "/" + name[4..].Replace('\\', '/'), name => name, StringComparer.Ordinal);

        Shown += async (_, _) =>
        {
            try { await InitializeBrowser(); }
            catch (Exception e)
            {
                if (!smoke) MessageBox.Show(this,
                    "Source Trace could not start the interface. Install the Microsoft Edge WebView2 Evergreen Runtime for x64 and try again.\n\n" + e.Message,
                    Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
                ExitCode = e is WebView2RuntimeNotFoundException ? 2 : 1;
                Close();
            }
        };
        FormClosing += (_, _) => lifetime.Cancel();
    }

    async Task InitializeBrowser()
    {
        string data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "SourceTrace", "WebView");
        // Single-file publishing extracts native DLLs beside the running CLR.
        // Point WebView2 at that directory even when the EXE is launched elsewhere.
        using var process = Process.GetCurrentProcess();
        var clr = process.Modules.Cast<ProcessModule>().FirstOrDefault(
            module => string.Equals(module.ModuleName, "coreclr.dll", StringComparison.OrdinalIgnoreCase));
        string? nativeDir = Path.GetDirectoryName(clr?.FileName);
        if (nativeDir != null && File.Exists(Path.Combine(nativeDir, "WebView2Loader.dll")))
            CoreWebView2Environment.SetLoaderDllFolderPath(nativeDir);
        var environment = await CoreWebView2Environment.CreateAsync(null, data);
        await browser.EnsureCoreWebView2Async(environment);
        var core = browser.CoreWebView2;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.AreHostObjectsAllowed = false;
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.IsPasswordAutosaveEnabled = false;
        core.Settings.IsGeneralAutofillEnabled = false;
        core.Settings.IsZoomControlEnabled = true;
        core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += (_, e) => ServeResource(environment, e);
        core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
        core.NavigationStarting += (_, e) =>
        {
            if (IsLocalPage(e.Uri)) return;
            e.Cancel = true;
            if (e.IsUserInitiated && !e.IsRedirected) OpenCitation(e.Uri);
        };
        core.NewWindowRequested += (_, e) =>
        {
            e.Handled = true;
            if (e.IsUserInitiated) OpenCitation(e.Uri);
        };
        core.WebMessageReceived += async (_, e) =>
        {
            if (IsLocalPage(e.Source)) await Lookup(e.WebMessageAsJson);
        };
        if (smoke)
        {
            core.NavigationCompleted += async (_, e) =>
            {
                try
                {
                    var value = await core.ExecuteScriptAsync(
                        "document.readyState === 'complete' && document.querySelector('#kinds')?.childElementCount === 5 && typeof window.SourceTraceReply === 'function'");
                    ExitCode = e.IsSuccess && value == "true" ? 0 : 1;
                }
                catch { ExitCode = 1; }
                Close();
            };
        }
        core.Navigate(Home);
    }

    void ServeResource(CoreWebView2Environment env, CoreWebView2WebResourceRequestedEventArgs e)
    {
        if (e.Request.Method == "GET" && Uri.TryCreate(e.Request.Uri, UriKind.Absolute, out var uri) &&
            uri.GetLeftPart(UriPartial.Authority) == Origin && resources.TryGetValue(uri.AbsolutePath, out var name))
        {
            string mime = Path.GetExtension(name).ToLowerInvariant() switch {
                ".html" => "text/html; charset=utf-8",
                ".js" or ".mjs" => "application/javascript; charset=utf-8",
                ".css" => "text/css; charset=utf-8",
                ".json" => "application/json",
                ".svg" => "image/svg+xml",
                ".png" => "image/png",
                ".jpg" or ".jpeg" => "image/jpeg",
                ".woff2" => "font/woff2",
                _ => "application/octet-stream"
            };
            e.Response = env.CreateWebResourceResponse(
                Assembly.GetExecutingAssembly().GetManifestResourceStream(name), 200, "OK",
                "Content-Type: " + mime + "\r\nX-Content-Type-Options: nosniff\r\nCache-Control: no-store");
            return;
        }
        e.Response = env.CreateWebResourceResponse(null, 403, "Blocked", "");
    }

    static bool IsLocalPage(string? url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.GetLeftPart(UriPartial.Path) == Home && uri.Query.Length == 0;

    static void OpenCitation(string text)
    {
        if (!Uri.TryCreate(text, UriKind.Absolute, out var uri) || uri.Scheme != "https" ||
            uri.UserInfo.Length > 0 || uri.Host == "app.sourcetrace.invalid") return;
        try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); }
        catch (System.ComponentModel.Win32Exception) { /* There may be no default browser. */ }
    }

    static bool Allowed(Uri uri)
    {
        if (uri.Scheme != "https" || !uri.IsDefaultPort || uri.UserInfo.Length != 0 || uri.Fragment.Length != 0)
            return false;
        return uri.IdnHost switch {
            "www.wikidata.org" => uri.AbsolutePath == "/w/api.php",
            "api.crossref.org" => uri.AbsolutePath == "/works",
            "www.ebi.ac.uk" => uri.AbsolutePath == "/europepmc/webservices/rest/search",
            "geocoding.geo.census.gov" => uri.AbsolutePath == "/geocoder/locations/onelineaddress",
            "photon.komoot.io" => uri.AbsolutePath == "/api/",
            "services2.arcgis.com" => uri.AbsolutePath == "/w657bnjzrjguNyOy/arcgis/rest/services/Pardata_Juris/FeatureServer/1/query",
            "keys.openpgp.org" => uri.Query.Length == 0 &&
                Regex.IsMatch(Uri.UnescapeDataString(uri.AbsolutePath),
                    @"\A/vks/v1/by-email/[^/@\\\s\p{C}]+@[^/@\\\s\p{C}]+\z"),
            _ => false
        };
    }

    async Task Lookup(string raw)
    {
        string? id = null;
        try
        {
            if (raw.Length > 16384) return;
            using var json = JsonDocument.Parse(raw);
            var message = json.RootElement;
            id = message.GetProperty("id").GetString();
            if (id is null || id.Length is 0 or > 128) return;
            var url = message.GetProperty("url").GetString();
            var accept = message.GetProperty("accept").GetString();
            if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || !Allowed(uri) ||
                accept is not ("application/json" or "application/pgp-keys"))
                throw new InvalidDataException();
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(lifetime.Token);
            timeout.CancelAfter(TimeSpan.FromSeconds(15));
            using var req = new HttpRequestMessage(HttpMethod.Get, uri);
            req.Headers.Accept.ParseAdd(accept);
            req.Headers.UserAgent.ParseAdd("SourceTrace/1.0");
            using var response = await client.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
            if (response.StatusCode != HttpStatusCode.OK)
            {
                await Reply(id, (int)response.StatusCode, "");
                return;
            }
            if (response.Content.Headers.ContentLength > MaxBody) throw new InvalidDataException();
            using var stream = await response.Content.ReadAsStreamAsync(timeout.Token);
            using var bytes = new MemoryStream();
            byte[] buffer = new byte[16384];
            int n;
            while ((n = await stream.ReadAsync(buffer, timeout.Token)) > 0)
            {
                if (bytes.Length + n > MaxBody) throw new InvalidDataException();
                bytes.Write(buffer, 0, n);
            }
            await Reply(id, 200, new UTF8Encoding(false, true).GetString(bytes.ToArray()));
        }
        catch (Exception) when (!lifetime.IsCancellationRequested)
        {
            if (id is {Length: > 0 and <= 128}) await Reply(id, 0, "Provider request failed.");
        }
        catch (Exception) when (lifetime.IsCancellationRequested) { }
    }

    async Task Reply(string id, int status, string text)
    {
        if (lifetime.IsCancellationRequested || !IsLocalPage(browser.Source?.AbsoluteUri)) return;
        await browser.CoreWebView2.ExecuteScriptAsync(
            $"window.SourceTraceReply({JsonSerializer.Serialize(id)},{status},{JsonSerializer.Serialize(text)})");
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            lifetime.Cancel();
            client.Dispose();
        }
        base.Dispose(disposing);
    }
}
