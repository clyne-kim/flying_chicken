package app.mhgames.flyingchicken;

import android.app.Activity;
import android.graphics.Canvas;
import android.graphics.Matrix;
import android.graphics.drawable.Drawable;
import android.os.SystemClock;
import android.util.Log;
import android.view.ViewGroup;
import android.widget.ImageView;

/**
 * 스플래시 그림(@drawable/splash, 라이트 · 다크)을 화면 전체에 덮는 뷰.
 * 게임이 타이틀을 그린 뒤 hide()를 부르면 걷힌다. 그 호출이 오지 않아도 MAX_MS 뒤에는 스스로 걷힌다.
 */
final class LaunchSplashOverlay extends ImageView {

    /** 게임이 빨리 떠도 그림이 깜빡이고 지나가지 않게 하는 최소 표시 시간 */
    private static final long MIN_MS = 1000;
    /** 게임의 신호가 없을 때의 안전장치. 느린 환경(에뮬레이터)에서 신호까지 8초 가까이 걸려 넉넉히 둔다 */
    private static final long MAX_MS = 20000;
    private static final long FADE_MS = 200;

    private final long createdAt = SystemClock.uptimeMillis();
    private long shownAt;
    private boolean hideRequested;
    private boolean removing;

    private LaunchSplashOverlay(Activity activity) {
        super(activity);
        setImageResource(R.drawable.splash);
        setScaleType(ScaleType.MATRIX);
        setBackgroundColor(activity.getColor(R.color.splash_background));
        setClickable(true); // 가려진 타이틀이 탭을 받지 않게
    }

    static LaunchSplashOverlay show(Activity activity) {
        LaunchSplashOverlay view = new LaunchSplashOverlay(activity);
        ViewGroup root = (ViewGroup) activity.getWindow().getDecorView();
        root.addView(view, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        view.postDelayed(() -> {
            if (!view.removing) {
                Log.w("LaunchSplash", "no hide() from the game, removing by timeout");
                view.remove();
            }
        }, MAX_MS);
        return view;
    }

    /**
     * 그림을 이 뷰가 아니라 창 전체 기준으로 가운데 채운다.
     * 게임이 상태바를 숨기면 뷰의 위치 · 크기가 바뀌는데, 그때 그림이 커지거나 움직이지 않게 한다
     */
    @Override
    protected void onLayout(boolean changed, int left, int top, int right, int bottom) {
        super.onLayout(changed, left, top, right, bottom);
        ViewGroup window = (ViewGroup) getParent();
        Drawable image = getDrawable();
        if (window == null || image == null) {
            return;
        }
        float w = image.getIntrinsicWidth();
        float h = image.getIntrinsicHeight();
        float scale = Math.max(window.getWidth() / w, window.getHeight() / h);
        Matrix matrix = new Matrix();
        matrix.setScale(scale, scale);
        matrix.postTranslate((window.getWidth() - w * scale) / 2 - left, (window.getHeight() - h * scale) / 2 - top);
        setImageMatrix(matrix);
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        if (shownAt == 0) {
            shownAt = SystemClock.uptimeMillis();
            if (hideRequested) {
                scheduleRemove();
            }
        }
    }

    void hide() {
        if (hideRequested) {
            return;
        }
        hideRequested = true;
        Log.d("LaunchSplash", "hide() after " + (SystemClock.uptimeMillis() - createdAt) + "ms");
        if (shownAt != 0) {
            scheduleRemove();
        }
    }

    private void scheduleRemove() {
        postDelayed(this::remove, Math.max(0, shownAt + MIN_MS - SystemClock.uptimeMillis()));
    }

    private void remove() {
        if (removing) {
            return;
        }
        removing = true;
        animate().alpha(0f).setDuration(FADE_MS).withEndAction(() -> {
            ViewGroup parent = (ViewGroup) getParent();
            if (parent != null) {
                parent.removeView(this);
            }
        });
    }
}
