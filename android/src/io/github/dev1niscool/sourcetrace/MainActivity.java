package io.github.dev1niscool.sourcetrace;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String INDEX = "https://" + HOST + "/index.html";
    private static final int PICK = 5, SAVE = 6, MAX_RESPONSE = 1024 * 1024;
    private final ThreadPoolExecutor workers = new ThreadPoolExecutor(2, 4, 30, TimeUnit.SECONDS,
            new ArrayBlockingQueue<Runnable>(8));
    private WebView web;
    private ValueCallback<Uri[]> selected;
    private byte[] export;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        if (Build.VERSION.SDK_INT >= 35) {
            // Keep webpage controls clear of the window decorations in edge-to-edge mode.
            getWindow().getDecorView().setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(android.view.WindowInsets.Type.systemBars()
                        | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return android.view.WindowInsets.CONSUMED;
            });
        }
        boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        int chrome = dark ? Color.rgb(23, 26, 37) : Color.rgb(238, 241, 246);
        getWindow().setStatusBarColor(chrome);
        getWindow().setNavigationBarColor(chrome);
        int flags = dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        getWindow().getDecorView().setSystemUiVisibility(flags);
        web = new WebView(this);
        web.setBackgroundColor(chrome);
        setContentView(web);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return asset(request.getUrl());
            }

            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (INDEX.equals(url.buildUpon().fragment(null).build().toString())) return false;
                if (request.isForMainFrame() && request.hasGesture() && "https".equals(url.getScheme())
                        && !HOST.equals(url.getHost()) && url.getHost() != null && url.getUserInfo() == null) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE));
                    } catch (ActivityNotFoundException ignored) {
                        notifyUser("No browser is available to open the citation.");
                    }
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                if (selected != null) selected.onReceiveValue(null);
                selected = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("*/*");
                try {
                    startActivityForResult(intent, PICK);
                } catch (ActivityNotFoundException unavailable) {
                    selected.onReceiveValue(null);
                    selected = null;
                }
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "NativeHost");
        web.loadUrl(INDEX);
    }

    private WebResourceResponse asset(Uri url) {
        if ("https".equals(url.getScheme()) && HOST.equals(url.getEncodedAuthority())) {
            String path = url.getPath();
            if (path != null && path.matches("/[A-Za-z0-9_./-]+") && !path.contains("..")) {
                try {
                    String ext = MimeTypeMap.getFileExtensionFromUrl(path);
                    String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                    if ("js".equals(ext) || "mjs".equals(ext)) mime = "text/javascript";
                    return new WebResourceResponse(mime == null ? "application/octet-stream" : mime,
                            "UTF-8", getAssets().open(path.substring(1)));
                } catch (IOException ignored) {}
            }
        }
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private final class Bridge {
        @JavascriptInterface public void request(String id, String url, String accept) {
            if (id == null || id.length() > 100) return;
            if (!Sources.accepts(url) || (!"application/json".equals(accept)
                    && !"application/pgp-keys".equals(accept))) {
                reply(id, 0, "Unapproved source request.");
                return;
            }
            try {
                workers.execute(() -> fetch(id, url, accept));
            } catch (RejectedExecutionException busy) {
                reply(id, 0, "Too many requests in progress.");
            }
        }

        @JavascriptInterface public void saveFile(String name, String text) {
            if (text == null || text.length() > 2 * MAX_RESPONSE) return;
            runOnUiThread(() -> {
                if (export != null) return;
                export = text.getBytes(StandardCharsets.UTF_8);
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/json").putExtra(Intent.EXTRA_TITLE,
                                name != null && name.matches("[A-Za-z0-9_.-]{1,80}") ? name : "snapshot.json");
                try {
                    startActivityForResult(intent, SAVE);
                } catch (ActivityNotFoundException unavailable) {
                    export = null;
                    notifyUser("The document picker is unavailable.");
                }
            });
        }
    }

    private void fetch(String id, String url, String accept) {
        HttpsURLConnection conn = null;
        try {
            conn = (HttpsURLConnection) new URL(url).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setUseCaches(false);
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(10000);
            conn.setRequestProperty("User-Agent", "SourceTrace/1.0 (public-record lookup)");
            conn.setRequestProperty("Accept", accept);
            conn.setRequestProperty("Accept-Encoding", "identity");
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(15);
            int status = conn.getResponseCode();
            if (status != 200) {
                reply(id, status, "");
                return;
            }
            if (conn.getContentLengthLong() > MAX_RESPONSE) throw new IOException();
            try (InputStream input = conn.getInputStream()) {
                ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                byte[] block = new byte[16384];
                int n;
                while ((n = input.read(block)) != -1) {
                    if (buffer.size() + n > MAX_RESPONSE || System.nanoTime() > deadline) throw new IOException();
                    buffer.write(block, 0, n);
                }
                reply(id, status, buffer.toString("UTF-8"));
            }
        } catch (Exception error) {
            reply(id, 0, "The source request could not be completed.");
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private void reply(String id, int code, String value) {
        runOnUiThread(() -> {
            if (isDestroyed()) return;
            String js = "window.SourceTraceReply(" + JSONObject.quote(id) + "," + code + ","
                    + JSONObject.quote(value) + ");";
            web.evaluateJavascript(js.replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"), null);
        });
    }

    @Override protected void onActivityResult(int request, int result, Intent intent) {
        super.onActivityResult(request, result, intent);
        Uri uri = result == RESULT_OK && intent != null ? intent.getData() : null;
        if (uri != null && !"content".equals(uri.getScheme())) uri = null;
        if (request == PICK && selected != null) {
            selected.onReceiveValue(uri == null ? null : new Uri[] {uri});
            selected = null;
        } else if (request == SAVE && export != null) {
            if (uri != null) {
                try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                    if (out == null) throw new IOException();
                    out.write(export);
                    notifyUser("Snapshot saved.");
                } catch (IOException | SecurityException failure) {
                    notifyUser("Could not write the snapshot.");
                }
            }
            export = null;
        }
    }

    private void notifyUser(String message) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show();
    }

    @Override protected void onDestroy() {
        if (selected != null) selected.onReceiveValue(null);
        workers.shutdownNow();
        web.removeJavascriptInterface("NativeHost");
        web.destroy();
        super.onDestroy();
    }
}
