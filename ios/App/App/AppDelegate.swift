import UIKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}

// MARK: - 시작 화면
// 클래스를 새 파일로 두면 Xcode 프로젝트 등록이 필요해 이 파일에 함께 둔다.

/// 바탕색 (라이트 · 다크). capacitor.config.ts의 backgroundColor는 값이 하나뿐이라 다크 모드에서 크림색이 번쩍인다
private let launchBackground = UIColor { traits in
    traits.userInterfaceStyle == .dark
        ? UIColor(red: 0x1F / 255.0, green: 0x19 / 255.0, blue: 0x15 / 255.0, alpha: 1)
        : UIColor(red: 0xFF / 255.0, green: 0xF4 / 255.0, blue: 0xE0 / 255.0, alpha: 1)
}

/// 웹뷰 바탕을 테마에 맞추고, 게임이 첫 화면을 그릴 때까지 스플래시 그림으로 덮는다 (Main.storyboard)
class MainViewController: CAPBridgeViewController {

    /// 게임의 신호가 없을 때의 안전장치
    private static let splashTimeout: TimeInterval = 20

    private var splash: UIImageView?

    override func capacitorDidLoad() {
        webView?.backgroundColor = launchBackground
        webView?.scrollView.backgroundColor = launchBackground
        bridge?.registerPluginInstance(LaunchSplashPlugin())
        showSplash()
    }

    /// 실행 화면(LaunchScreen.storyboard)과 같은 그림 · 같은 배치라 이어져 보인다
    private func showSplash() {
        let image = UIImageView(image: UIImage(named: "Splash"))
        image.contentMode = .scaleAspectFill
        image.clipsToBounds = true
        image.backgroundColor = launchBackground
        image.isUserInteractionEnabled = true // 가려진 타이틀이 탭을 받지 않게
        image.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(image)
        NSLayoutConstraint.activate([
            image.topAnchor.constraint(equalTo: view.topAnchor),
            image.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            image.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            image.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])
        splash = image
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.splashTimeout) { [weak self] in
            guard let self = self, self.splash != nil else { return }
            NSLog("LaunchSplash: no hide() from the game, removing by timeout")
            self.hideSplash()
        }
    }

    func hideSplash() {
        guard let image = splash else { return }
        splash = nil
        UIView.animate(withDuration: 0.2, animations: { image.alpha = 0 }, completion: { _ in image.removeFromSuperview() })
    }
}

/// 게임(웹뷰)이 타이틀을 그린 뒤 스플래시 그림을 걷게 한다 (src/native.ts)
@objc(LaunchSplashPlugin)
class LaunchSplashPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "LaunchSplashPlugin"
    let jsName = "LaunchSplash"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise)]

    @objc func hide(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            (self?.bridge?.viewController as? MainViewController)?.hideSplash()
            call.resolve()
        }
    }
}
