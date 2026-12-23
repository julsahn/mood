package io.github.julsahn.mood;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.health.connect.HealthConnectManager;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;

/** 웹앱 화면을 앱 안에서 띄우고, 웹에서 할 수 없는 일(Health Connect, 파일 저장)만 대신한다. */
public class MainActivity extends Activity {
    // 이 용도로 예약된 주소라 실제 사이트와 겹치지 않는다. 바꾸면 저장된 기록을 읽지 못한다.
    private static final String HOST = "appassets.androidplatform.net";
    private static final Map<String, String> TYPES = Map.of(
            "html", "text/html", "js", "text/javascript", "css", "text/css",
            "png", "image/png", "webmanifest", "application/manifest+json");
    private static final int HEALTH = 1;
    private static final int OPEN_FILE = 2;
    private static final int SAVE_FILE = 3;

    private WebView web;
    private HealthReader health;
    private ValueCallback<Uri[]> openFile;
    private String savingText;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        health = new HealthReader(this);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.bg));
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(true);
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Files());
        web.addJavascriptInterface(new Bridge(), "MoodNative");
        setContentView(web);
        web.loadUrl("https://" + HOST + "/index.html");
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    /** 증상 고르기 같은 창이 열려 있으면 그 창만 닫는다. */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(() => { const d = document.querySelector('dialog[open]'); d?.close(); return Boolean(d); })()",
                closed -> { if (!"true".equals(closed)) moveTaskToBack(true); });
    }

    private void result(String name, JSONObject value) {
        if (isDestroyed()) return;
        web.evaluateJavascript("moodNativeResult(" + JSONObject.quote(name) + "," + value + ")", null);
    }

    private void readHealth() {
        health.read(value -> result("health", value));
    }

    private void fileResult(boolean ok) {
        try {
            result("file", new JSONObject().put("ok", ok));
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        if (code == HEALTH) readHealth();
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (code == OPEN_FILE && openFile != null) {
            openFile.onReceiveValue(uri == null ? null : new Uri[] {uri});
            openFile = null;
        } else if (code == SAVE_FILE) {
            fileResult(uri != null && savingText != null && write(uri, savingText));
            savingText = null;
        }
    }

    private boolean write(Uri uri, String text) {
        try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
            if (out == null) return false;
            out.write(text.getBytes(StandardCharsets.UTF_8));
            return true;
        } catch (IOException | SecurityException e) {
            return false;
        }
    }

    /** 자바스크립트에서 부른다. 별도 스레드에서 불리므로 화면 스레드로 넘긴다. */
    private final class Bridge {
        @JavascriptInterface
        public void readHealth(boolean askPermission) {
            runOnUiThread(() -> {
                boolean all = true;
                for (String p : HealthReader.PERMISSIONS) all &= health.granted(p);
                if (!health.available()) result("health", HealthReader.error("unavailable"));
                else if (askPermission && !all) requestPermissions(HealthReader.PERMISSIONS, HEALTH);
                else MainActivity.this.readHealth();
            });
        }

        @JavascriptInterface
        public void openPermissions() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(HealthConnectManager.ACTION_MANAGE_HEALTH_PERMISSIONS)
                            .putExtra(Intent.EXTRA_PACKAGE_NAME, getPackageName()));
                } catch (ActivityNotFoundException | SecurityException e) {
                    startActivity(new Intent("android.health.connect.action.HEALTH_HOME_SETTINGS"));
                }
            });
        }

        @JavascriptInterface
        public void saveFile(String name, String text) {
            runOnUiThread(() -> {
                savingText = text;
                try {
                    startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE)
                            .setType("application/json")
                            .putExtra(Intent.EXTRA_TITLE, name), SAVE_FILE);
                } catch (ActivityNotFoundException e) {
                    savingText = null;
                    fileResult(false);
                }
            });
        }
    }

    /** 앱 안의 파일만 보여주고, 다른 주소는 모두 막는다. */
    private final class Pages extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !HOST.equals(request.getUrl().getHost());
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!"https".equals(url.getScheme())) return null;
            String name = url.getLastPathSegment();
            String type = name == null ? null : TYPES.get(name.substring(name.lastIndexOf('.') + 1));
            if (HOST.equals(url.getHost()) && type != null) {
                try {
                    return new WebResourceResponse(type, "utf-8", getAssets().open(name));
                } catch (IOException e) {
                    // 아래에서 404로 답한다.
                }
            }
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Map.of(), null);
        }
    }

    private final class Files extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (openFile != null) openFile.onReceiveValue(null);
            openFile = callback;
            try {
                // 백업 파일을 json으로 알아보지 못하는 저장소가 있어 종류를 가리지 않는다.
                startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), OPEN_FILE);
            } catch (ActivityNotFoundException e) {
                openFile = null;
                return false;
            }
            return true;
        }
    }
}
