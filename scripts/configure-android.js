import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const androidDir = path.join(rootDir, 'android');
const appDir = path.join(androidDir, 'app');
const manifestPath = path.join(appDir, 'src/main/AndroidManifest.xml');
const resPath = path.join(appDir, 'src/main/res');
const logoPath = path.join(rootDir, 'public/logo.png');
const stringsXmlPath = path.join(resPath, 'values/strings.xml');
const buildGradlePath = path.join(appDir, 'build.gradle');
const rootBuildGradlePath = path.join(androidDir, 'build.gradle');
const variablesGradlePath = path.join(androidDir, 'variables.gradle');
const keystoreSrcPath = path.join(rootDir, 'scripts/lumo-signing.keystore');
const keystoreDestPath = path.join(appDir, 'lumo-signing.keystore');

console.log('--- Configuring Android for Lyinqi Chat v1.8.2 ---');

// 1. Copy deterministic Lumo signing keystore so every APK update installs cleanly without signature conflict
if (fs.existsSync(keystoreSrcPath) && fs.existsSync(appDir)) {
  fs.copyFileSync(keystoreSrcPath, keystoreDestPath);
  console.log('✓ Deterministic Lumo signing keystore copied to android/app/lumo-signing.keystore.');
}

// 2. Optimize minSdkVersion in variables.gradle (Android 8.0+ / SDK 26 for modern Android 15/16 compatibility)
if (fs.existsSync(variablesGradlePath)) {
  let varsGradle = fs.readFileSync(variablesGradlePath, 'utf8');
  varsGradle = varsGradle.replace(/minSdkVersion\s*=\s*\d+/, 'minSdkVersion = 26');
  fs.writeFileSync(variablesGradlePath, varsGradle, 'utf8');
  console.log('✓ variables.gradle set minSdkVersion = 26 (compatible with modern Android 15/16).');
}

// 2b. Add Google Maven Central mirror in root android/build.gradle to avoid repo.maven.apache.org 429 rate limits
if (fs.existsSync(rootBuildGradlePath)) {
  let rootGradle = fs.readFileSync(rootBuildGradlePath, 'utf8');
  if (!rootGradle.includes('maven-central.storage-download.googleapis.com')) {
    rootGradle = rootGradle.replace(
      /mavenCentral\(\)/g,
      'maven { url "https://maven-central.storage-download.googleapis.com/maven2/" }\n        mavenCentral()'
    );
    fs.writeFileSync(rootBuildGradlePath, rootGradle, 'utf8');
    console.log('✓ android/build.gradle configured with Google Maven Central mirror.');
  }
}

// 3. Android Manifest permissions, hardware acceleration & features
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');

  const permissions = [
    'android.permission.INTERNET',
    'android.permission.ACCESS_NETWORK_STATE',
    'android.permission.WAKE_LOCK',
    'android.permission.VIBRATE',
    'android.permission.POST_NOTIFICATIONS',
    'android.permission.RECEIVE_BOOT_COMPLETED',
    'android.permission.USE_FULL_SCREEN_INTENT',
    'android.permission.FOREGROUND_SERVICE',
    'android.permission.CAMERA',
    'android.permission.RECORD_AUDIO',
    'android.permission.MODIFY_AUDIO_SETTINGS',
  ];

  const features = [
    '<uses-feature android:name="android.hardware.camera" android:required="false" />',
    '<uses-feature android:name="android.hardware.camera.autofocus" android:required="false" />',
    '<uses-feature android:name="android.hardware.microphone" android:required="false" />',
  ];

  let addedPerms = '';
  for (const perm of permissions) {
    if (!manifest.includes(perm)) {
      addedPerms += `    <uses-permission android:name="${perm}" />\n`;
    }
  }

  for (const feat of features) {
    if (!manifest.includes(feat)) {
      addedPerms += `    ${feat}\n`;
    }
  }

  if (!manifest.includes('android:usesCleartextTraffic="true"')) {
    manifest = manifest.replace(
      '<application',
      '<application android:usesCleartextTraffic="true" android:hardwareAccelerated="true"'
    );
  } else if (!manifest.includes('android:hardwareAccelerated="true"')) {
    manifest = manifest.replace(
      '<application',
      '<application android:hardwareAccelerated="true"'
    );
  }

  if (addedPerms) {
    manifest = manifest.replace('</manifest>', `${addedPerms}</manifest>`);
  }

  // Register Google OAuth deep-link callback (id.lumo.app://login-callback) on MainActivity
  if (!manifest.includes('android:scheme="id.lumo.app"')) {
    const oauthIntentFilter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="id.lumo.app" android:host="login-callback" />
            </intent-filter>`;
    if (manifest.includes('</activity>')) {
      manifest = manifest.replace('</activity>', `${oauthIntentFilter}\n        </activity>`);
      console.log('✓ Added OAuth deep-link intent-filter (id.lumo.app://login-callback) to AndroidManifest.xml.');
    }
  }

  // Register FCM default notification icon, color & channel when app is closed
  if (!manifest.includes('com.google.firebase.messaging.default_notification_icon') && manifest.includes('</application>')) {
    const fcmMetaData = `
        <meta-data
            android:name="com.google.firebase.messaging.default_notification_icon"
            android:resource="@drawable/ic_stat_lumo" />
        <meta-data
            android:name="com.google.firebase.messaging.default_notification_color"
            android:resource="@color/lumo_notif_color" />
        <meta-data
            android:name="com.google.firebase.messaging.default_notification_channel_id"
            android:value="lumo_messages" />`;
    manifest = manifest.replace('</application>', `${fcmMetaData}\n    </application>`);
    console.log('✓ Added FCM default notification icon, color & channel metadata to AndroidManifest.xml.');
  }

  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('✓ AndroidManifest.xml updated with notifications, OAuth deep-link, background wake, camera, audio & GPU acceleration.');
} else {
  console.log('! AndroidManifest.xml not found yet (will be created by cap add android).');
}

// 3b. Inject Native LYinqbo In-App Chromium WebView Plugin (loads YouTube, Google, IG, TikTok, etc. 100% inside APK)
const javaRootDir = path.join(appDir, 'src/main/java');
if (fs.existsSync(javaRootDir)) {
  const targetJavaPkgDir = path.join(javaRootDir, 'id/lumo/app');
  if (!fs.existsSync(targetJavaPkgDir)) {
    fs.mkdirSync(targetJavaPkgDir, { recursive: true });
  }

  const lyinqboPluginJava = `package id.lumo.app;

import android.app.Activity;
import android.app.Dialog;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.text.InputType;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "LyinqboWebView")
public class LyinqboWebViewPlugin extends Plugin {

    private Dialog activeDialog;
    private WebView activeWebView;
    private WebChromeClient activeChromeClient;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private View customFullscreenView;
    private String currentUrl = "";
    private String currentTitle = "";

    private int dp(Activity act, int value) {
        return Math.round(
            TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                value,
                act.getResources().getDisplayMetrics()
            )
        );
    }

    private TextView createIconButton(Activity act, String label, int textSizeSp, boolean primaryPill) {
        TextView btn = new TextView(act);
        btn.setText(label);
        btn.setTextColor(Color.WHITE);
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, textSizeSp);
        btn.setTypeface(Typeface.DEFAULT_BOLD);
        btn.setGravity(Gravity.CENTER);
        if (primaryPill) {
            GradientDrawable bg = new GradientDrawable();
            bg.setColor(Color.parseColor("#1D4ED8"));
            bg.setCornerRadius(dp(act, 10));
            btn.setBackground(bg);
            btn.setPadding(dp(act, 10), dp(act, 6), dp(act, 10), dp(act, 6));
        } else {
            TypedValue outValue = new TypedValue();
            act.getTheme().resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, outValue, true);
            btn.setBackgroundResource(outValue.resourceId);
        }
        return btn;
    }

    private String resolveInputToUrl(String raw) {
        String trimmed = raw == null ? "" : raw.trim();
        if (trimmed.isEmpty()) return "";
        String lower = trimmed.toLowerCase();
        if (lower.startsWith("javascript:") || lower.startsWith("data:") || lower.startsWith("file:") || lower.startsWith("vbscript:")) {
            return "";
        }
        if (lower.startsWith("http://") || lower.startsWith("https://")) {
            return trimmed;
        }
        if (!trimmed.contains(" ") && trimmed.matches("^[a-zA-Z0-9-]+(\\\\.[a-zA-Z0-9-]+)+([/:?#].*)?$")) {
            return "https://" + trimmed;
        }
        try {
            return "https://www.google.com/search?q=" + URLEncoder.encode(trimmed, StandardCharsets.UTF_8.name());
        } catch (Exception e) {
            return "https://www.google.com/search?q=" + Uri.encode(trimmed);
        }
    }

    private String formatHostLabel(String url) {
        try {
            Uri u = Uri.parse(url);
            String host = u.getHost();
            if (host != null && !host.isEmpty()) {
                return host.startsWith("www.") ? host.substring(4) : host;
            }
        } catch (Exception ignored) {}
        return url != null ? url : "";
    }

    @PluginMethod
    public void open(PluginCall call) {
        String rawUrl = call.getString("url");
        if (rawUrl == null || (!rawUrl.startsWith("http://") && !rawUrl.startsWith("https://"))) {
            call.reject("URL harus diawali http:// atau https://");
            return;
        }

        Activity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            call.reject("Activity tidak tersedia");
            return;
        }

        activity.runOnUiThread(() -> {
            if (activeDialog != null && activeDialog.isShowing() && activeWebView != null) {
                activeWebView.loadUrl(rawUrl);
                JSObject ret = new JSObject();
                ret.put("opened", true);
                call.resolve(ret);
                return;
            }

            currentUrl = rawUrl;
            currentTitle = call.getString("title", formatHostLabel(rawUrl));

            Dialog dialog = new Dialog(activity, android.R.style.Theme_Black_NoTitleBar);
            dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
            Window win = dialog.getWindow();
            if (win != null) {
                win.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
                win.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
                win.setStatusBarColor(Color.parseColor("#0F172A"));
                win.setNavigationBarColor(Color.parseColor("#0F172A"));
                win.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
            }

            FrameLayout rootFrame = new FrameLayout(activity);
            rootFrame.setBackgroundColor(Color.parseColor("#0F172A"));

            LinearLayout browserColumn = new LinearLayout(activity);
            browserColumn.setOrientation(LinearLayout.VERTICAL);
            browserColumn.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            ));

            // Top Chrome Toolbar (56dp)
            LinearLayout toolbar = new LinearLayout(activity);
            toolbar.setOrientation(LinearLayout.HORIZONTAL);
            toolbar.setGravity(Gravity.CENTER_VERTICAL);
            toolbar.setBackgroundColor(Color.parseColor("#0F172A"));
            toolbar.setPadding(dp(activity, 6), dp(activity, 6), dp(activity, 8), dp(activity, 6));
            LinearLayout.LayoutParams toolbarLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(activity, 54)
            );
            toolbar.setLayoutParams(toolbarLp);

            TextView closeBtn = createIconButton(activity, "✕", 16, false);
            LinearLayout.LayoutParams iconLp = new LinearLayout.LayoutParams(dp(activity, 38), dp(activity, 38));
            toolbar.addView(closeBtn, iconLp);

            TextView backBtn = createIconButton(activity, "‹", 22, false);
            toolbar.addView(backBtn, new LinearLayout.LayoutParams(dp(activity, 36), dp(activity, 38)));

            TextView fwdBtn = createIconButton(activity, "›", 22, false);
            toolbar.addView(fwdBtn, new LinearLayout.LayoutParams(dp(activity, 36), dp(activity, 38)));

            EditText urlInput = new EditText(activity);
            GradientDrawable inputBg = new GradientDrawable();
            inputBg.setColor(Color.parseColor("#1E293B"));
            inputBg.setCornerRadius(dp(activity, 20));
            urlInput.setBackground(inputBg);
            urlInput.setTextColor(Color.WHITE);
            urlInput.setHintTextColor(Color.parseColor("#94A3B8"));
            urlInput.setHint("Cari atau ketik URL...");
            urlInput.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
            urlInput.setSingleLine(true);
            urlInput.setEllipsize(TextUtils.TruncateAt.END);
            urlInput.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
            urlInput.setImeOptions(EditorInfo.IME_ACTION_GO);
            urlInput.setPadding(dp(activity, 12), dp(activity, 6), dp(activity, 12), dp(activity, 6));
            urlInput.setText(formatHostLabel(rawUrl));
            LinearLayout.LayoutParams urlLp = new LinearLayout.LayoutParams(0, dp(activity, 38), 1f);
            urlLp.setMargins(dp(activity, 4), 0, dp(activity, 6), 0);
            toolbar.addView(urlInput, urlLp);

            TextView reloadBtn = createIconButton(activity, "↻", 17, false);
            toolbar.addView(reloadBtn, new LinearLayout.LayoutParams(dp(activity, 34), dp(activity, 38)));

            TextView homeBtn = createIconButton(activity, "⌂", 17, false);
            toolbar.addView(homeBtn, new LinearLayout.LayoutParams(dp(activity, 34), dp(activity, 38)));

            TextView shareBtn = createIconButton(activity, "Kirim", 11, true);
            LinearLayout.LayoutParams shareLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                dp(activity, 34)
            );
            shareLp.setMargins(dp(activity, 4), 0, 0, 0);
            toolbar.addView(shareBtn, shareLp);

            browserColumn.addView(toolbar);

            // Thin Loading Progress Bar
            ProgressBar progressBar = new ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal);
            progressBar.setMax(100);
            progressBar.setProgress(10);
            LinearLayout.LayoutParams pbLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(activity, 3)
            );
            browserColumn.addView(progressBar, pbLp);

            // Full Chromium WebView
            WebView webView = new WebView(activity);
            webView.setBackgroundColor(Color.WHITE);
            LinearLayout.LayoutParams wvLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            );
            browserColumn.addView(webView, wvLp);

            FrameLayout fullscreenContainer = new FrameLayout(activity);
            fullscreenContainer.setBackgroundColor(Color.BLACK);
            fullscreenContainer.setVisibility(View.GONE);
            fullscreenContainer.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            ));

            rootFrame.addView(browserColumn);
            rootFrame.addView(fullscreenContainer);

            ViewCompat.setOnApplyWindowInsetsListener(rootFrame, (v, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                        | WindowInsetsCompat.Type.displayCutout()
                        | WindowInsetsCompat.Type.ime()
                );
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });

            WebSettings settings = webView.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setAllowFileAccess(true);
            settings.setAllowContentAccess(true);
            settings.setUseWideViewPort(true);
            settings.setLoadWithOverviewMode(true);
            settings.setSupportZoom(true);
            settings.setBuiltInZoomControls(true);
            settings.setDisplayZoomControls(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
            settings.setJavaScriptCanOpenWindowsAutomatically(true);
            settings.setSupportMultipleWindows(false);
            String defaultUa = settings.getUserAgentString();
            if (defaultUa != null && defaultUa.contains("; wv")) {
                settings.setUserAgentString(defaultUa.replace("; wv", ""));
            }

            CookieManager cm = CookieManager.getInstance();
            cm.setAcceptCookie(true);
            cm.setAcceptThirdPartyCookies(webView, true);

            Runnable syncNavState = () -> {
                backBtn.setAlpha(webView.canGoBack() ? 1.0f : 0.45f);
                fwdBtn.setAlpha(webView.canGoForward() ? 1.0f : 0.35f);
                if (!urlInput.hasFocus() && currentUrl != null && !currentUrl.isEmpty()) {
                    urlInput.setText(formatHostLabel(currentUrl));
                }
            };

            webView.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    Uri reqUri = request.getUrl();
                    if (reqUri == null) return false;
                    String target = reqUri.toString();
                    String scheme = reqUri.getScheme() == null ? "" : reqUri.getScheme().toLowerCase();
                    if ("http".equals(scheme) || "https".equals(scheme)) {
                        return false; // Always keep browsing inside LYinqbo WebView
                    }
                    if ("intent".equals(scheme)) {
                        try {
                            Intent intent = Intent.parseUri(target, Intent.URI_INTENT_SCHEME);
                            String fallbackUrl = intent.getStringExtra("browser_fallback_url");
                            if (fallbackUrl != null && (fallbackUrl.startsWith("http://") || fallbackUrl.startsWith("https://"))) {
                                view.loadUrl(fallbackUrl);
                                return true;
                            }
                        } catch (Exception ignored) {}
                        return true;
                    }
                    if ("tel".equals(scheme) || "mailto".equals(scheme)) {
                        try {
                            Intent i = new Intent(Intent.ACTION_VIEW, reqUri);
                            activity.startActivity(i);
                        } catch (Exception ignored) {}
                        return true;
                    }
                    return true;
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    super.onPageFinished(view, url);
                    if (url != null && (url.startsWith("http://") || url.startsWith("https://"))) {
                        currentUrl = url;
                    }
                    String t = view.getTitle();
                    if (t != null && !t.trim().isEmpty()) {
                        currentTitle = t.trim();
                    }
                    syncNavState.run();

                    JSObject navObj = new JSObject();
                    navObj.put("url", currentUrl);
                    navObj.put("title", currentTitle);
                    notifyListeners("navigated", navObj);
                }
            });

            WebChromeClient chromeClient = new WebChromeClient() {
                @Override
                public void onProgressChanged(WebView view, int newProgress) {
                    if (newProgress >= 100) {
                        progressBar.setVisibility(View.GONE);
                    } else {
                        if (progressBar.getVisibility() != View.VISIBLE) {
                            progressBar.setVisibility(View.VISIBLE);
                        }
                        progressBar.setProgress(newProgress);
                    }
                }

                @Override
                public void onReceivedTitle(WebView view, String title) {
                    if (title != null && !title.trim().isEmpty()) {
                        currentTitle = title.trim();
                    }
                }

                @Override
                public void onShowCustomView(View view, CustomViewCallback callback) {
                    if (customFullscreenView != null) {
                        onHideCustomView();
                    }
                    customFullscreenView = view;
                    customViewCallback = callback;
                    fullscreenContainer.addView(view);
                    fullscreenContainer.setVisibility(View.VISIBLE);
                    browserColumn.setVisibility(View.GONE);
                }

                @Override
                public void onHideCustomView() {
                    if (customFullscreenView == null) return;
                    fullscreenContainer.setVisibility(View.GONE);
                    fullscreenContainer.removeView(customFullscreenView);
                    customFullscreenView = null;
                    browserColumn.setVisibility(View.VISIBLE);
                    if (customViewCallback != null) {
                        try {
                            customViewCallback.onCustomViewHidden();
                        } catch (Exception ignored) {}
                        customViewCallback = null;
                    }
                }
            };
            activeChromeClient = chromeClient;
            webView.setWebChromeClient(chromeClient);

            urlInput.setOnFocusChangeListener((v, hasFocus) -> {
                if (hasFocus) {
                    urlInput.setText(currentUrl);
                    urlInput.selectAll();
                } else {
                    urlInput.setText(formatHostLabel(currentUrl));
                }
            });

            urlInput.setOnEditorActionListener((v, actionId, event) -> {
                if (actionId == EditorInfo.IME_ACTION_GO || actionId == EditorInfo.IME_ACTION_DONE
                    || (event != null && event.getKeyCode() == KeyEvent.KEYCODE_ENTER && event.getAction() == KeyEvent.ACTION_DOWN)) {
                    String resolved = resolveInputToUrl(urlInput.getText().toString());
                    if (!resolved.isEmpty()) {
                        webView.loadUrl(resolved);
                    }
                    urlInput.clearFocus();
                    InputMethodManager imm = (InputMethodManager) activity.getSystemService(Activity.INPUT_METHOD_SERVICE);
                    if (imm != null) {
                        imm.hideSoftInputFromWindow(urlInput.getWindowToken(), 0);
                    }
                    return true;
                }
                return false;
            });

            backBtn.setOnClickListener(v -> {
                if (webView.canGoBack()) {
                    webView.goBack();
                } else {
                    dialog.dismiss();
                }
            });

            fwdBtn.setOnClickListener(v -> {
                if (webView.canGoForward()) {
                    webView.goForward();
                }
            });

            reloadBtn.setOnClickListener(v -> webView.reload());

            homeBtn.setOnClickListener(v -> dialog.dismiss());

            closeBtn.setOnClickListener(v -> dialog.dismiss());

            webView.setDownloadListener((dlUrl, userAgent, contentDisposition, mimetype, contentLength) -> {
                if (dlUrl != null && (dlUrl.startsWith("http://") || dlUrl.startsWith("https://"))) {
                    try {
                        Intent dlIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(dlUrl));
                        activity.startActivity(dlIntent);
                    } catch (Exception ignored) {}
                }
            });

            shareBtn.setOnClickListener(v -> {
                JSObject shareObj = new JSObject();
                shareObj.put("url", currentUrl);
                shareObj.put("title", currentTitle);
                notifyListeners("shareUrl", shareObj);
                dialog.dismiss();
            });

            dialog.setOnKeyListener((d, keyCode, event) -> {
                if (keyCode == KeyEvent.KEYCODE_BACK && event.getAction() == KeyEvent.ACTION_UP) {
                    if (customFullscreenView != null && activeChromeClient != null) {
                        activeChromeClient.onHideCustomView();
                        return true;
                    }
                    if (webView.canGoBack()) {
                        webView.goBack();
                        return true;
                    }
                    dialog.dismiss();
                    return true;
                }
                return false;
            });

            dialog.setOnDismissListener(d -> {
                try {
                    if (customFullscreenView != null && activeChromeClient != null) {
                        activeChromeClient.onHideCustomView();
                    }
                    webView.stopLoading();
                    webView.onPause();
                    webView.loadUrl("about:blank");
                    webView.destroy();
                } catch (Exception ignored) {}
                activeChromeClient = null;
                activeWebView = null;
                activeDialog = null;

                JSObject closedObj = new JSObject();
                closedObj.put("lastUrl", currentUrl);
                closedObj.put("lastTitle", currentTitle);
                notifyListeners("closed", closedObj);
            });

            dialog.setContentView(rootFrame);
            activeDialog = dialog;
            activeWebView = webView;
            dialog.show();
            webView.loadUrl(rawUrl);

            JSObject ret = new JSObject();
            ret.put("opened", true);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void close(PluginCall call) {
        Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> {
                if (activeDialog != null && activeDialog.isShowing()) {
                    activeDialog.dismiss();
                }
                call.resolve();
            });
        } else {
            call.resolve();
        }
    }

    @Override
    protected void handleOnDestroy() {
        if (activeDialog != null && activeDialog.isShowing()) {
            try {
                activeDialog.dismiss();
            } catch (Exception ignored) {}
        }
        super.handleOnDestroy();
    }
}
`;

  fs.writeFileSync(path.join(targetJavaPkgDir, 'LyinqboWebViewPlugin.java'), lyinqboPluginJava, 'utf8');
  console.log('✓ Injected native LyinqboWebViewPlugin.java (Chromium WebView in-app browser).');

  // Register LyinqboWebViewPlugin in MainActivity.java
  const findMainActivity = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const hit = findMainActivity(full);
        if (hit) return hit;
      } else if (entry.name === 'MainActivity.java') {
        return full;
      }
    }
    return null;
  };
  const mainActivityPath = findMainActivity(javaRootDir);
  if (mainActivityPath) {
    let mainJava = fs.readFileSync(mainActivityPath, 'utf8');
    if (!mainJava.includes('LyinqboWebViewPlugin')) {
      if (!mainJava.includes('import id.lumo.app.LyinqboWebViewPlugin;')) {
        mainJava = mainJava.replace(
          /import com\.getcapacitor\.BridgeActivity;/,
          'import com.getcapacitor.BridgeActivity;\nimport id.lumo.app.LyinqboWebViewPlugin;'
        );
      }
      mainJava = mainJava.replace(
        /super\.onCreate\(savedInstanceState\);/,
        'registerPlugin(LyinqboWebViewPlugin.class);\n        super.onCreate(savedInstanceState);'
      );
      fs.writeFileSync(mainActivityPath, mainJava, 'utf8');
      console.log('✓ Registered LyinqboWebViewPlugin in MainActivity.java.');
    }
  }
}

// 4. Set App Name to "Lyinqi Chat" in strings.xml
if (fs.existsSync(stringsXmlPath)) {
  let stringsXml = fs.readFileSync(stringsXmlPath, 'utf8');
  stringsXml = stringsXml.replace(
    /<string name="app_name">.*?<\/string>/,
    '<string name="app_name">Lyinqi Chat</string>'
  );
  stringsXml = stringsXml.replace(
    /<string name="title_activity_main">.*?<\/string>/,
    '<string name="title_activity_main">Lyinqi Chat</string>'
  );
  fs.writeFileSync(stringsXmlPath, stringsXml, 'utf8');
  console.log('✓ strings.xml set app_name to "Lyinqi Chat".');
}

// 5. Configure Version 1.6.2 (versionCode 162) + Release SigningConfig in android/app/build.gradle
const googleServicesDestPath = path.join(appDir, 'google-services.json');
const rootGoogleServicesSrc = path.join(rootDir, 'google-services.json');
if (fs.existsSync(rootGoogleServicesSrc) && fs.existsSync(appDir)) {
  fs.copyFileSync(rootGoogleServicesSrc, googleServicesDestPath);
  console.log('✓ Copied root google-services.json to android/app/google-services.json.');
}
const hasGoogleServicesJson = fs.existsSync(googleServicesDestPath);
if (hasGoogleServicesJson && fs.existsSync(rootBuildGradlePath)) {
  let rootGradle = fs.readFileSync(rootBuildGradlePath, 'utf8');
  if (!rootGradle.includes('com.google.gms:google-services')) {
    rootGradle = rootGradle.replace(
      /(dependencies\s*\{)/,
      '$1\n        classpath \'com.google.gms:google-services:4.4.2\''
    );
    fs.writeFileSync(rootBuildGradlePath, rootGradle, 'utf8');
    console.log('✓ Added com.google.gms:google-services classpath to android/build.gradle.');
  }
}

if (fs.existsSync(buildGradlePath)) {
  let gradle = fs.readFileSync(buildGradlePath, 'utf8');
  gradle = gradle.replace(/versionCode\s+\d+/, 'versionCode 182');
  gradle = gradle.replace(/versionName\s+".*?"/, 'versionName "1.8.2"');

  if (!gradle.includes('lumoSigning')) {
    const signingBlock = `    signingConfigs {
        lumoSigning {
            storeFile file('lumo-signing.keystore')
            storePassword 'lumo2026android'
            keyAlias 'lumokey'
            keyPassword 'lumo2026android'
            enableV1Signing = true
            enableV2Signing = true
            enableV3Signing = true
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.lumoSigning
        }
        release {
            signingConfig signingConfigs.lumoSigning
            minifyEnabled false
            shrinkResources false
        }`;
    gradle = gradle.replace(/buildTypes\s*\{/, signingBlock);
  }

  if (hasGoogleServicesJson && !gradle.includes('com.google.gms.google-services')) {
    gradle += `\napply plugin: 'com.google.gms.google-services'\n`;
    console.log('✓ Applied com.google.gms.google-services plugin in android/app/build.gradle.');
  }

  fs.writeFileSync(buildGradlePath, gradle, 'utf8');
  console.log('✓ build.gradle configured to Version 1.8.2 (versionCode 182) with release signing.');
}

// 6. Add monochrome notification vector icon (ic_stat_lumo.xml) & notification color for Android
if (fs.existsSync(resPath)) {
  const valuesDir = path.join(resPath, 'values');
  if (!fs.existsSync(valuesDir)) {
    fs.mkdirSync(valuesDir, { recursive: true });
  }
  const lumoColorsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="lumo_notif_color">#0284C7</color>
</resources>
`;
  fs.writeFileSync(path.join(valuesDir, 'lumo_colors.xml'), lumoColorsXml, 'utf8');
  console.log('✓ Added Android notification color resource (lumo_notif_color).');

  const drawableDir = path.join(resPath, 'drawable');
  if (!fs.existsSync(drawableDir)) {
    fs.mkdirSync(drawableDir, { recursive: true });
  }
  const notifIconXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#FFFFFFFF"
        android:pathData="M20,2H4C2.9,2 2,2.9 2,4v18l4,-4h14c1.1,0 2,-0.9 2,-2V4C22,2.9 21.1,2 20,2zM13.5,13.5l-1.5,3l-1.5,-3l-3,-1.5l3,-1.5l1.5,-3l1.5,3l3,1.5L13.5,13.5z" />
</vector>
`;
  fs.writeFileSync(path.join(drawableDir, 'ic_stat_lumo.xml'), notifIconXml, 'utf8');
  console.log('✓ Added Android notification smallIcon drawable (ic_stat_lumo.xml).');
}

// 7. Replace Launcher Icons with Lumo Logo across all densities
if (fs.existsSync(logoPath) && fs.existsSync(resPath)) {
  const logoBuffer = fs.readFileSync(logoPath);
  const mipmapDirs = [
    'mipmap-mdpi',
    'mipmap-hdpi',
    'mipmap-xhdpi',
    'mipmap-xxhdpi',
    'mipmap-xxxhdpi',
  ];

  for (const dir of mipmapDirs) {
    const targetDir = path.join(resPath, dir);
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
    for (const iconName of [
      'ic_launcher.png',
      'ic_launcher_round.png',
      'ic_launcher_foreground.png',
      'ic_launcher_background.png',
    ]) {
      fs.writeFileSync(path.join(targetDir, iconName), logoBuffer);
    }
  }

  // Remove default Capacitor adaptive XML so all Android launchers display Lumo logo PNG directly
  const anydpiDir = path.join(resPath, 'mipmap-anydpi-v26');
  if (fs.existsSync(anydpiDir)) {
    fs.rmSync(anydpiDir, { recursive: true, force: true });
    console.log('✓ Removed default Capacitor anydpi-v26 icons so native Lumo logo is always displayed.');
  }

  // Copy to drawable splash screens if present
  const drawableDirs = [
    'drawable',
    'drawable-port-hdpi',
    'drawable-port-mdpi',
    'drawable-port-xhdpi',
    'drawable-port-xxhdpi',
    'drawable-port-xxxhdpi',
    'drawable-land-hdpi',
    'drawable-land-mdpi',
    'drawable-land-xhdpi',
    'drawable-land-xxhdpi',
    'drawable-land-xxxhdpi',
  ];
  for (const dir of drawableDirs) {
    const targetDir = path.join(resPath, dir);
    if (fs.existsSync(targetDir)) {
      for (const name of ['splash.png', 'ic_launcher_foreground.png']) {
        const dest = path.join(targetDir, name);
        if (fs.existsSync(dest)) {
          fs.writeFileSync(dest, logoBuffer);
        }
      }
    }
  }

  console.log('✓ Android app launcher icons & splash replaced with official Lumo logo.');
}

console.log('--- Android Configuration Complete ---');
