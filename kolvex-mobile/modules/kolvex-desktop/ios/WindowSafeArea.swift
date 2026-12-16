import ExpoModulesCore
import UIKit

/// iPadOS 26: the first time a window goes from a smaller size to the full screen, UIKit can
/// leave the window's top safe area at the small window's 10pt, under a 32pt status bar,
/// until the app is sent to the background. Every page then sits too high, and neither a
/// layout pass nor a frame change refreshes the value. This adds the missing height to the
/// root view controller, and takes it off again as soon as UIKit reports the right one.
public final class WindowSafeAreaSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    #if !targetEnvironment(macCatalyst)
      if #available(iOS 26.0, *), UIDevice.current.userInterfaceIdiom == .pad {
        NotificationCenter.default.addObserver(
          self, selector: #selector(sceneDidActivate),
          name: UIScene.didActivateNotification, object: nil)
      }
    #endif
    return true
  }

  @objc private func sceneDidActivate(_ notification: Notification) {
    guard let scene = notification.object as? UIWindowScene else { return }
    for window in scene.windows where window.rootViewController != nil {
      if window.subviews.contains(where: { $0 is SafeAreaProbe }) { continue }
      let probe = SafeAreaProbe(frame: window.bounds)
      window.insertSubview(probe, at: 0)
    }
  }
}

/// An empty view behind the app that hears about the window's size and safe area.
private final class SafeAreaProbe: UIView {
  private var recheck: DispatchWorkItem?

  override init(frame: CGRect) {
    super.init(frame: frame)
    autoresizingMask = [.flexibleWidth, .flexibleHeight]
    isUserInteractionEnabled = false
    isAccessibilityElement = false
  }

  required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

  override func layoutSubviews() {
    super.layoutSubviews()
    changed()
  }

  override func safeAreaInsetsDidChange() {
    super.safeAreaInsetsDidChange()
    changed()
  }

  private func changed() {
    correct()
    // The status bar can settle after the window's last layout pass.
    recheck?.cancel()
    let item = DispatchWorkItem { [weak self] in self?.correct() }
    recheck = item
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.5, execute: item)
  }

  private func correct() {
    guard let window, let scene = window.windowScene, let root = window.rootViewController
    else { return }
    let fullScreen = window.bounds.size == scene.screen.bounds.size
    let statusBar = scene.statusBarManager?.statusBarFrame.height ?? 0
    // The window's own inset never includes the correction below, so this cannot loop.
    let missing = fullScreen ? max(0, statusBar - window.safeAreaInsets.top) : 0
    if abs(root.additionalSafeAreaInsets.top - missing) > 0.5 {
      root.additionalSafeAreaInsets.top = missing
    }
  }
}
