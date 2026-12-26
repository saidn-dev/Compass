package io.github.saidndev.compass;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

/** Your own Compass, full screen. It asks for the address once and checks that a Compass answers there. */
public final class MainActivity extends Activity {
    private static final int PICK_FILE = 1;
    private String address;
    private WebView web;
    private ValueCallback<Uri[]> picking;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        address = settings().getString("address", null);
        if (address == null) askAddress("");
        else openCompass();
    }

    private SharedPreferences settings() {
        return getSharedPreferences("app", MODE_PRIVATE);
    }

    // --- Compass itself ---

    private void openCompass() {
        closeWeb();
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.black));
        WebSettings options = web.getSettings();
        options.setJavaScriptEnabled(true);
        options.setDomStorageEnabled(true);
        options.setAllowFileAccess(false);
        options.setAllowContentAccess(false);
        options.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.addJavascriptInterface(new PageBridge(this), "CompassApp");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new FilePicker());
        web.setDownloadListener((url, agent, disposition, type, length) -> download(url, agent, disposition, type));
        setContentView(web);
        web.loadUrl(address + "/");
    }

    private void closeWeb() {
        if (web == null) return;
        ViewGroup parent = (ViewGroup) web.getParent();
        if (parent != null) parent.removeView(web);
        web.destroy();
        web = null;
    }

    private final class Pages extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            String link = request.getUrl().toString();
            if (Address.same(address, link)) return false;
            // Any other site opens in the browser, so only Compass can ever reach CompassApp.
            if (request.isForMainFrame() && URLUtil.isNetworkUrl(link)) openOutside(request.getUrl());
            return true;
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) showUnreachable();
        }

        @Override
        public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
            handler.cancel();
            showUnreachable();
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            CookieManager.getInstance().flush();
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            openCompass();
            return true;
        }
    }

    private void openOutside(Uri link) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, link));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "No browser found.", Toast.LENGTH_SHORT).show();
        }
    }

    private void download(String url, String agent, String disposition, String type) {
        if (!Address.same(address, url)) return;
        String name = URLUtil.guessFileName(url, disposition, type);
        DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url))
            .setMimeType(type)
            .addRequestHeader("User-Agent", agent)
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
        String cookie = CookieManager.getInstance().getCookie(url);
        if (cookie != null) request.addRequestHeader("Cookie", cookie);
        getSystemService(DownloadManager.class).enqueue(request);
        Toast.makeText(this, "Saving to Downloads", Toast.LENGTH_SHORT).show();
    }

    private final class FilePicker extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result, FileChooserParams params) {
            if (picking != null) picking.onReceiveValue(null);
            picking = result;
            try {
                // Many phones don't know a .json file's type, so any file can be picked; the page checks it.
                startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PICK_FILE);
                return true;
            } catch (ActivityNotFoundException e) {
                picking = null;
                return false;
            }
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request != PICK_FILE || picking == null) return;
        picking.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        picking = null;
    }

    void askForNotifications() {
        if (Build.VERSION.SDK_INT >= 33
            && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 2);
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onDestroy() {
        closeWeb();
        super.onDestroy();
    }

    // --- The two screens of the app's own ---

    private void showUnreachable() {
        LinearLayout screen = screen("Can't reach Compass", "Check your connection. Your reminders still ring.");
        screen.addView(button("Try again", true, v -> openCompass()));
        screen.addView(button("Change address", false, v -> askAddress(address)));
        setContentView(screen);
        getWindow().getDecorView().post(this::closeWeb);
    }

    private void askAddress(String known) {
        LinearLayout screen = screen("Compass", "The address of your own Compass.");
        EditText box = new EditText(this);
        box.setHint("compass.example.com");
        box.setText(known);
        box.setSingleLine(true);
        box.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        box.setTextColor(getColor(R.color.text));
        box.setHintTextColor(getColor(R.color.soft));
        screen.addView(box, wide(0));
        TextView problem = words("", 15, R.color.gold);
        problem.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        Button open = button("Open Compass", true, null);
        open.setOnClickListener(v -> check(box.getText().toString(), open, problem));
        box.setOnEditorActionListener((v, action, event) -> open.performClick());
        screen.addView(open);
        screen.addView(problem, wide(16));
        setContentView(screen);
    }

    /** Only a Compass is kept as the address, so a typing mistake never gets the password. */
    private void check(String typed, Button open, TextView problem) {
        String found = Address.clean(typed);
        if (found == null) {
            problem.setText("Type an address like compass.example.com. It needs https, except on your home Wi-Fi.");
            return;
        }
        open.setEnabled(false);
        problem.setText("Looking for Compass…");
        new Thread(() -> {
            String wrong = whatIsWrong(found);
            runOnUiThread(() -> {
                if (isDestroyed()) return;
                open.setEnabled(true);
                problem.setText(wrong);
                if (!wrong.isEmpty()) return;
                settings().edit().putString("address", found).apply();
                address = found;
                openCompass();
            });
        }).start();
    }

    private static String whatIsWrong(String address) {
        HttpURLConnection line = null;
        try {
            line = (HttpURLConnection) java.net.URI.create(address + "/manifest.webmanifest").toURL().openConnection();
            line.setConnectTimeout(10_000);
            line.setReadTimeout(10_000);
            line.setInstanceFollowRedirects(false);
            if (line.getResponseCode() != 200) return "There is no Compass at that address.";
            try (InputStream in = line.getInputStream()) {
                byte[] start = new byte[8192];
                int size = 0;
                for (int n; size < start.length && (n = in.read(start, size, start.length - size)) > 0;) size += n;
                String name = new JSONObject(new String(start, 0, size, StandardCharsets.UTF_8)).optString("name");
                return name.equals("Compass") ? "" : "There is no Compass at that address.";
            }
        } catch (JSONException e) {
            return "There is no Compass at that address.";
        } catch (IOException e) {
            return "Can't reach that address. Check it and your connection.";
        } finally {
            if (line != null) line.disconnect();
        }
    }

    private LinearLayout screen(String title, String text) {
        LinearLayout screen = new LinearLayout(this);
        screen.setOrientation(LinearLayout.VERTICAL);
        screen.setGravity(Gravity.CENTER_VERTICAL);
        screen.setPadding(dp(28), dp(28), dp(28), dp(28));
        screen.addView(words(title, 30, R.color.text));
        screen.addView(words(text, 16, R.color.soft), wide(8));
        return screen;
    }

    private TextView words(String text, int size, int color) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(size);
        view.setTextColor(getColor(color));
        return view;
    }

    private Button button(String text, boolean main, View.OnClickListener click) {
        Button button = new Button(this);
        button.setText(text);
        button.setAllCaps(false);
        button.setTextSize(16);
        button.setTextColor(getColor(main ? R.color.black : R.color.text));
        button.setBackgroundTintList(ColorStateList.valueOf(main ? getColor(R.color.gold) : 0xFF2A2622));
        button.setMinHeight(dp(52));
        button.setOnClickListener(click);
        button.setLayoutParams(wide(16));
        return button;
    }

    private LinearLayout.LayoutParams wide(int above) {
        LinearLayout.LayoutParams size = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        size.topMargin = dp(above);
        return size;
    }

    private int dp(int size) {
        return Math.round(size * getResources().getDisplayMetrics().density);
    }
}
