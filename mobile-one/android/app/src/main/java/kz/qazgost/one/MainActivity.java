package kz.qazgost.one;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private ActivityResultLauncher<String> askPermission;
    private Runnable whenAllowed;
    private Runnable whenDenied;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        askPermission = registerForActivityResult(new ActivityResultContracts.RequestPermission(), (ok) -> {
            Runnable next = ok ? whenAllowed : whenDenied;
            whenAllowed = null;
            whenDenied = null;
            if (next != null) next.run();
        });
        super.onCreate(savedInstanceState);
        final WebView web = getBridge().getWebView();
        web.addJavascriptInterface(new NativeBridge(this, web), "QGNative");
        web.loadUrl(getBridge().getLocalUrl()); // мост виден странице только после новой загрузки

        // «Назад»: что именно закрыть или куда вернуться, решает сама страница (src/OneApp.jsx → __qgBack)
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                web.evaluateJavascript("window.__qgBack ? window.__qgBack() : 'exit'", (res) -> {
                    if (res == null || res.contains("exit")) moveTaskToBack(true);
                });
            }
        });
    }

    /** Выполнить действие, когда разрешение есть; если его ещё нет — спросить */
    void withPermission(String name, Runnable allowed, Runnable denied) {
        if (ContextCompat.checkSelfPermission(this, name) == PackageManager.PERMISSION_GRANTED) {
            allowed.run();
            return;
        }
        whenAllowed = allowed;
        whenDenied = denied;
        askPermission.launch(name);
    }

    void withMicrophone(Runnable allowed, Runnable denied) {
        withPermission(Manifest.permission.RECORD_AUDIO, allowed, denied);
    }
}
