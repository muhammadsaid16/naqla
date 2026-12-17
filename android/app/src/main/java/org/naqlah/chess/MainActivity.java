package org.naqlah.chess;

import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.util.Base64;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.Toast;
import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Locale;

public class MainActivity extends ComponentActivity {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private WebView webView;
    private ValueCallback<Uri[]> fileCallback;
    private byte[] pendingExport;
    private final ActivityResultLauncher<Intent> filePicker = registerForActivityResult(
        new ActivityResultContracts.StartActivityForResult(), result -> {
            if (fileCallback != null) {
                fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result.getResultCode(), result.getData()));
                fileCallback = null;
            }
        });
    private final ActivityResultLauncher<Intent> exporter = registerForActivityResult(
        new ActivityResultContracts.StartActivityForResult(), result -> {
            byte[] data = pendingExport; pendingExport = null;
            if (result.getResultCode() != RESULT_OK || result.getData() == null || data == null) return;
            Uri uri = result.getData().getData();
            if (uri == null) return;
            new Thread(() -> {
                try (OutputStream stream = getContentResolver().openOutputStream(uri)) {
                    if (stream == null) throw new IOException("No output stream");
                    stream.write(data);
                    runOnUiThread(() -> toast("اتحفظ الملف في المكان اللي اخترته."));
                } catch (IOException error) { runOnUiThread(() -> toast("تعذّر حفظ الملف. جرّب مكانًا آخر.")); }
            }, "Naqlah-export").start();
        });

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        LinearLayout root = new LinearLayout(this);
        root.setBackgroundColor(Color.rgb(24, 24, 24));
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            } else view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        webView = new WebView(this);
        root.addView(webView, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        webView.setBackgroundColor(Color.rgb(24, 24, 24));
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true); // User-selected JSON and PGN via the system document picker.
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setSupportMultipleWindows(false);
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder().addPathHandler("/", this::assetResponse).build();
        webView.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                WebResourceResponse response = loader.shouldInterceptRequest(request.getUrl());
                // App assets stay bundled. Only the chess API and pinned optional engine use the network.
                Uri uri = request.getUrl();
                if (response == null && !request.isForMainFrame()
                        && "https".equals(uri.getScheme())
                        && "naqlah-chess-lab.mohamed-2673.chatgpt.site".equals(uri.getHost())
                        && "/api/chess".equals(uri.getPath())) return null;
                if (response == null && !request.isForMainFrame()
                        && "https".equals(uri.getScheme())
                        && "naqla-beta.vercel.app".equals(uri.getHost())
                        && "/downloads/stockfish-19-full.wasm".equals(uri.getPath())) return null;
                // The embedded renderer never falls back to a remote website for missing files.
                return response != null ? response : missingResponse();
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (ORIGIN.equals(uri.getScheme() + "://" + uri.getAuthority())) return false;
                if (request.isForMainFrame() && ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme()))) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
                    catch (ActivityNotFoundException error) { toast("افتح الرابط من متصفح خارجي عند اتصالك بالإنترنت."); }
                }
                return true;
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (url.startsWith(ORIGIN + "/")) view.evaluateJavascript("document.addEventListener('click',function(e){const a=e.target.closest?.('a[target=\\\"_blank\\\"]');if(a)a.removeAttribute('target');},true)", null);
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE); intent.setType("*/*");
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try { filePicker.launch(intent); }
                catch (ActivityNotFoundException error) { fileCallback.onReceiveValue(null); fileCallback = null; toast("مدير الملفات غير متاح على الجهاز."); }
                return true;
            }
        });
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(webView, "NaqlahNative", Collections.singleton(ORIGIN), (view, message, sourceOrigin, isMainFrame, reply) -> {
                if (!isMainFrame || !ORIGIN.equals(sourceOrigin.toString())) return;
                try {
                    String raw = message.getData();
                    if (raw == null || raw.length() > 24 * 1024 * 1024) throw new IllegalArgumentException();
                    JSONObject value = new JSONObject(raw);
                    String action = value.getString("action");
                    if (raw.length() > 12 * 1024 * 1024 && !"checkpointProgress".equals(action)) throw new IllegalArgumentException();
                    if ("checkpointProgress".equals(action)) {
                        String text = value.getString("text");
                        if (text.length() > 5 * 1024 * 1024) throw new IllegalArgumentException();
                        JSONObject progress = new JSONObject(text);
                        long revision = progress.optLong("_nativeRevision", 0);
                        if (progress.optInt("version") != 1 || !progress.has("reviews") || !progress.has("schedules") || revision < 1 || revision > 9007199254740991L) throw new IllegalArgumentException();
                        android.content.SharedPreferences.Editor editor = getSharedPreferences("naqlah-checkpoints", MODE_PRIVATE).edit().putString("progress", text);
                        if (value.has("previous")) {
                            String previous = value.isNull("previous") ? null : value.getString("previous");
                            if (previous != null && previous.length() > 5 * 1024 * 1024) throw new IllegalArgumentException();
                            editor.putBoolean("progressHasReplacement", true).putString("progressReplacement", previous);
                        }
                        if (!editor.commit()) toast("تعذّر تثبيت حفظ تقدمك على الجهاز.");
                        return;
                    }
                    if ("checkpointGame".equals(action)) {
                        String text = value.getString("text");
                        if (text.length() > 6 * 1024 * 1024) throw new IllegalArgumentException();
                        JSONObject game = new JSONObject(text);
                        if (!game.has("pgn") || !game.has("color") || !game.has("reviews")) throw new IllegalArgumentException();
                        if (!getSharedPreferences("naqlah-checkpoints", MODE_PRIVATE).edit().putString("game", text).commit()) toast("تعذّر تثبيت حفظ المباراة على الجهاز.");
                        return;
                    }
                    if (pendingExport != null) { toast("كمّل حفظ الملف الحالي الأول."); return; }
                    String filename = value.getString("filename");
                    String mime;
                    byte[] payload;
                    if ("saveText".equals(action)) {
                        if (!filename.matches("[A-Za-z0-9_-]{1,100}\\.(json|pgn)")) throw new IllegalArgumentException();
                        payload = value.getString("text").getBytes(StandardCharsets.UTF_8);
                        if (payload.length > 6 * 1024 * 1024) throw new IllegalArgumentException();
                        mime = filename.endsWith(".json") ? "application/json" : "application/x-chess-pgn";
                    } else if ("saveBinary".equals(action)) {
                        if (!filename.matches("[A-Za-z0-9_-]{1,100}\\.(png|mp4|webm)")) throw new IllegalArgumentException();
                        mime = value.getString("mime");
                        payload = Base64.decode(value.getString("base64"), Base64.DEFAULT);
                        if (payload.length < 12 || payload.length > 8 * 1024 * 1024) throw new IllegalArgumentException();
                        boolean png = filename.endsWith(".png") && "image/png".equals(mime) && (payload[0] & 255) == 137 && payload[1] == 80 && payload[2] == 78 && payload[3] == 71;
                        boolean mp4 = filename.endsWith(".mp4") && "video/mp4".equals(mime) && payload[4] == 102 && payload[5] == 116 && payload[6] == 121 && payload[7] == 112;
                        boolean webm = filename.endsWith(".webm") && "video/webm".equals(mime) && payload[0] == 26 && payload[1] == 69 && (payload[2] & 255) == 223 && (payload[3] & 255) == 163;
                        if (!png && !mp4 && !webm) throw new IllegalArgumentException();
                    } else return;
                    pendingExport = payload;
                    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType(mime);
                    intent.putExtra(Intent.EXTRA_TITLE, filename);
                    exporter.launch(intent);
                } catch (Exception error) { pendingExport = null; toast("تعذّر تجهيز الملف للحفظ."); }
            });
        } else toast("حدّث Android System WebView لتفعيل تصدير الملفات.");
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                webView.evaluateJavascript("(()=>{const d=document.querySelector('dialog[open]');if(d){d.dispatchEvent(new Event('cancel',{cancelable:true}));return true;}return false;})()", result -> {
                    if ("true".equals(result)) return;
                    if (webView.canGoBack()) webView.goBack();
                    else new AlertDialog.Builder(MainActivity.this).setMessage("تقفل نقلة؟ تقدمك المحفوظ هيفضل على الجهاز.").setPositiveButton("اقفل", (dialog, which) -> finish()).setNegativeButton("كمّل", null).show();
                });
            }
        });
        // Restore once per Activity, before the app reads WebView's asynchronously flushed storage.
        String checkpoint = getSharedPreferences("naqlah-checkpoints", MODE_PRIVATE).getString("game", null);
        if (checkpoint != null && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            String marker = "naqlah:restore:" + System.nanoTime();
            String script = "(()=>{if(window!==top)return;try{const marker=" + JSONObject.quote(marker) + ";if(sessionStorage.getItem(marker))return;sessionStorage.setItem(marker,'1');const saved=JSON.parse(" + JSONObject.quote(checkpoint) + ");let current=null;try{current=JSON.parse(localStorage.getItem('naqlah:game:v1'))}catch{}if(!current||(Number(saved.revision)||0)>=(Number(current.revision)||0))localStorage.setItem('naqlah:game:v1',JSON.stringify(saved));}catch{}})()";
            WebViewCompat.addDocumentStartJavaScript(webView, script, Collections.singleton(ORIGIN));
        }
        String progressCheckpoint = getSharedPreferences("naqlah-checkpoints", MODE_PRIVATE).getString("progress", null);
        if (progressCheckpoint != null && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            String marker = "naqlah:restore-progress:" + System.nanoTime();
            boolean hasReplacement = getSharedPreferences("naqlah-checkpoints", MODE_PRIVATE).getBoolean("progressHasReplacement", false);
            String previous = getSharedPreferences("naqlah-checkpoints", MODE_PRIVATE).getString("progressReplacement", null);
            String replacementScript = hasReplacement ? "Object.defineProperty(window,'NaqlahProgressReplacement',{value:" + (previous == null ? "null" : JSONObject.quote(previous)) + ",writable:false});" : "";
            // The TypeScript storage reader validates both snapshots before choosing a revision.
            String script = "(()=>{if(window!==top)return;try{const marker=" + JSONObject.quote(marker) + ";if(sessionStorage.getItem(marker))return;sessionStorage.setItem(marker,'1');Object.defineProperty(window,'NaqlahProgressCheckpoint',{value:" + JSONObject.quote(progressCheckpoint) + ",writable:false});" + replacementScript + "}catch{}})()";
            WebViewCompat.addDocumentStartJavaScript(webView, script, Collections.singleton(ORIGIN));
            getSharedPreferences("naqlah-checkpoints", MODE_PRIVATE).edit().remove("progressHasReplacement").remove("progressReplacement").commit();
        }
        webView.loadUrl(ORIGIN + "/index.html");
    }
    private WebResourceResponse assetResponse(String path) {
        String file = path.isEmpty() ? "index.html" : path;
        if (file.contains("..") || file.contains("\\") || file.startsWith("/")) return missingResponse();
        String extension = file.substring(file.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        String mime;
        switch (extension) {
            case "wasm": mime = "application/wasm"; break;
            case "js": mime = "application/javascript"; break;
            case "css": mime = "text/css"; break;
            case "json": mime = "application/json"; break;
            case "svg": mime = "image/svg+xml"; break;
            case "woff2": mime = "font/woff2"; break;
            case "png": mime = "image/png"; break;
            case "txt": mime = "text/plain"; break;
            default: mime = "text/html";
        }
        try { return new WebResourceResponse(mime, mime.startsWith("text/") || extension.equals("js") || extension.equals("json") || extension.equals("svg") ? "UTF-8" : null, getAssets().open("site/" + file)); }
        catch (IOException error) { return missingResponse(); }
    }
    private WebResourceResponse missingResponse() { return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found", Collections.emptyMap(), new ByteArrayInputStream(new byte[0])); }
    private void toast(String message) { Toast.makeText(this, message, Toast.LENGTH_LONG).show(); }
    @Override protected void onDestroy() { if (fileCallback != null) fileCallback.onReceiveValue(null); if (webView != null) webView.destroy(); super.onDestroy(); }
}
