package app.mhgames.flyingchicken;

import android.os.Build;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private LaunchSplashOverlay splash;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(LaunchSplashPlugin.class);
        super.onCreate(savedInstanceState);
        // Android 12+의 시스템 시작 화면은 아이콘만 보여주므로, 스플래시 그림을 한 번 더 띄운다.
        // 첫 프레임부터 덮도록 여기서 바로 붙인다
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            splash = LaunchSplashOverlay.show(this);
        }
    }

    void hideLaunchSplash() {
        if (splash != null) {
            splash.hide();
        }
    }
}
