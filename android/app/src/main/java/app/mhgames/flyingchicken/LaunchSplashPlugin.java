package app.mhgames.flyingchicken;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** 게임(웹뷰)이 타이틀을 그린 뒤 스플래시 그림을 걷게 한다 (src/native.ts) */
@CapacitorPlugin(name = "LaunchSplash")
public class LaunchSplashPlugin extends Plugin {

    @PluginMethod
    public void hide(PluginCall call) {
        getActivity().runOnUiThread(() -> ((MainActivity) getActivity()).hideLaunchSplash());
        call.resolve();
    }
}
