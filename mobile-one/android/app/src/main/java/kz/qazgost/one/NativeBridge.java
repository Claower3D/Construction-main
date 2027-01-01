package kz.qazgost.one;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import org.json.JSONObject;

/** То, чего нет у страницы внутри приложения: сохранить файл, напечатать, поделиться, распознать речь. В JS — window.QGNative. */
public class NativeBridge {
    private final MainActivity activity;
    private final WebView web;
    private WebView printing; // держим ссылку, пока идёт печать, иначе система соберёт страницу раньше времени
    private SpeechRecognizer speech;

    NativeBridge(MainActivity activity, WebView web) {
        this.activity = activity;
        this.web = web;
    }

    /** Сохраняет файл и возвращает его адрес; пустая строка — не получилось */
    @JavascriptInterface
    public String saveFile(String name, String mime, String base64) {
        try {
            byte[] data = Base64.decode(base64, Base64.DEFAULT);
            if (Build.VERSION.SDK_INT >= 29) {
                ContentResolver cr = activity.getContentResolver();
                ContentValues v = new ContentValues();
                v.put(MediaStore.Downloads.DISPLAY_NAME, name);
                v.put(MediaStore.Downloads.MIME_TYPE, mime);
                v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/QazGost");
                v.put(MediaStore.Downloads.IS_PENDING, 1);
                Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (uri == null) return "";
                try (OutputStream out = cr.openOutputStream(uri)) {
                    if (out == null) return "";
                    out.write(data);
                }
                v.clear();
                v.put(MediaStore.Downloads.IS_PENDING, 0);
                cr.update(uri, v, null, null);
                return uri.toString();
            }
            // Android 9 и старше: папка приложения доступна без разрешения, оттуда файл открывается и отправляется
            File dir = new File(activity.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "QazGost");
            if (!dir.exists() && !dir.mkdirs()) return "";
            File file = new File(dir, name);
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(data);
            }
            return FileProvider.getUriForFile(activity, activity.getPackageName() + ".fileprovider", file).toString();
        } catch (Exception e) {
            return "";
        }
    }

    private boolean start(Intent intent) {
        try {
            activity.startActivity(intent);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean openFile(String uri, String mime) {
        Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse(uri), mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        return start(i) || shareFile(uri, mime); // нет программы для просмотра — предлагаем отправить
    }

    @JavascriptInterface
    public boolean shareFile(String uri, String mime) {
        Intent i = new Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, Uri.parse(uri)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        i.setClipData(android.content.ClipData.newRawUri("", Uri.parse(uri)));
        return start(Intent.createChooser(i, null).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
    }

    @JavascriptInterface
    public boolean shareText(String text) {
        return start(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null));
    }

    @JavascriptInterface
    public boolean openUrl(String url) {
        Uri u = Uri.parse(url);
        String s = u.getScheme() == null ? "" : u.getScheme().toLowerCase();
        if (!(s.equals("http") || s.equals("https") || s.equals("tel") || s.equals("mailto") || s.equals("whatsapp") || s.equals("geo"))) return false;
        return start(new Intent(s.equals("tel") ? Intent.ACTION_DIAL : Intent.ACTION_VIEW, u));
    }

    /** Окно печати Android; там же «Сохранить как PDF» */
    @JavascriptInterface
    public void printHtml(String html, String title) {
        activity.runOnUiThread(() -> {
            printing = new WebView(activity);
            printing.getSettings().setJavaScriptEnabled(false); // печатаем готовый вид, сценарии документа не нужны
            printing.setWebViewClient(new WebViewClient() {
                private boolean sent = false;

                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    return true;
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    if (sent) return;
                    sent = true;
                    PrintManager pm = (PrintManager) activity.getSystemService(Context.PRINT_SERVICE);
                    if (pm != null) pm.print(title, view.createPrintDocumentAdapter(title), new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
                }
            });
            printing.loadDataWithBaseURL("https://localhost/", html, "text/html", "UTF-8", null);
        });
    }

    // ── голос ──
    private void tell(String type, String text) {
        web.post(() -> web.evaluateJavascript("window.__qgSpeech && window.__qgSpeech(" + JSONObject.quote(type) + "," + JSONObject.quote(text == null ? "" : text) + ")", null));
    }

    @JavascriptInterface
    public boolean canListen() {
        return SpeechRecognizer.isRecognitionAvailable(activity);
    }

    @JavascriptInterface
    public void listen(String lang) {
        activity.runOnUiThread(() -> activity.withMicrophone(() -> startSpeech(lang), () -> tell("error", "not-allowed")));
    }

    @JavascriptInterface
    public void stopListening(boolean drop) {
        activity.runOnUiThread(() -> {
            if (speech == null) return;
            if (drop) speech.cancel(); else speech.stopListening();
        });
    }

    private static String best(Bundle b) {
        ArrayList<String> l = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return l == null || l.isEmpty() ? "" : l.get(0);
    }

    private void startSpeech(String lang) {
        if (speech != null) speech.destroy();
        speech = SpeechRecognizer.createSpeechRecognizer(activity);
        speech.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle p) { tell("start", ""); }
            @Override public void onBeginningOfSpeech() { }
            @Override public void onRmsChanged(float v) { }
            @Override public void onBufferReceived(byte[] b) { }
            @Override public void onEndOfSpeech() { }
            @Override public void onEvent(int t, Bundle p) { }
            @Override public void onPartialResults(Bundle b) { String s = best(b); if (!s.isEmpty()) tell("partial", s); }
            @Override public void onResults(Bundle b) { tell("final", best(b)); }
            @Override public void onError(int code) {
                boolean quiet = code == SpeechRecognizer.ERROR_NO_MATCH || code == SpeechRecognizer.ERROR_SPEECH_TIMEOUT;
                boolean net = code == SpeechRecognizer.ERROR_NETWORK || code == SpeechRecognizer.ERROR_NETWORK_TIMEOUT;
                tell("error", quiet ? "no-speech" : net ? "network" : code == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ? "not-allowed" : "aborted");
            }
        });
        speech.startListening(new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true));
    }
}
