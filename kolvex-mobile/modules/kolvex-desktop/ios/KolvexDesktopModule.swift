import ExpoModulesCore
import UIKit

public final class KolvexDesktopModule: Module {
  private var observers: [NSObjectProtocol] = []

  public func definition() -> ModuleDefinition {
    Name("KolvexDesktop")

    Events("onFullscreenChange")

    /// Only a Mac window can take the whole display.
    Constant("canFullscreen") { () -> Bool in
      #if targetEnvironment(macCatalyst)
        return true
      #else
        return false
      #endif
    }

    AsyncFunction("setFullscreen") { (on: Bool) -> Bool in
      MacWindow.setFullscreen(on)
    }.runOnQueue(.main)

    AsyncFunction("isFullscreen") { () -> Bool in
      MacWindow.isFullscreen
    }.runOnQueue(.main)

    OnStartObserving {
      for (name, on) in [
        ("NSWindowDidEnterFullScreenNotification", true),
        ("NSWindowDidExitFullScreenNotification", false),
      ] {
        self.observers.append(
          NotificationCenter.default.addObserver(
            forName: NSNotification.Name(name), object: nil, queue: .main
          ) { [weak self] _ in
            self?.sendEvent("onFullscreenChange", ["fullscreen": on])
          })
      }
    }

    OnStopObserving {
      self.observers.forEach(NotificationCenter.default.removeObserver)
      self.observers = []
    }

    View(ChartPointerView.self) {
      Events("onPointer", "onScroll", "onMagnify", "onKey")
    }

    View(PlainEdgesView.self) {
      ViewName("PlainEdges")
    }
  }
}

/// iOS and macOS 26 fade every scroll view's content out under the status or title bar. A web
/// view used as artwork has to reach the window's edge, so this turns the fade off inside it.
final class PlainEdgesView: ExpoView {
  override func didMoveToWindow() {
    super.didMoveToWindow()
    clearEdges(in: self)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    clearEdges(in: self)
  }

  private func clearEdges(in view: UIView) {
    guard #available(iOS 26.0, *) else { return }
    if let scroll = view as? UIScrollView {
      for edge in [
        scroll.topEdgeEffect, scroll.bottomEdgeEffect, scroll.leftEdgeEffect,
        scroll.rightEdgeEffect,
      ] { edge.isHidden = true }
    }
    view.subviews.forEach(clearEdges)
  }
}

/// The AppKit window behind the app. Catalyst has no UIKit call that enters full screen, so
/// this sends AppKit's public `toggleFullScreen:` through the Objective-C runtime.
private enum MacWindow {
  private static let fullScreenMask: UInt = 1 << 14

  private static var window: NSObject? {
    #if targetEnvironment(macCatalyst)
      guard let type = NSClassFromString("NSApplication") as? NSObject.Type,
        let app = type.value(forKey: "sharedApplication") as? NSObject
      else { return nil }
      if let window = app.value(forKey: "mainWindow") as? NSObject { return window }
      let windows = app.value(forKey: "windows") as? [NSObject] ?? []
      return windows.first { $0.value(forKey: "canBecomeMainWindow") as? Bool == true }
    #else
      return nil
    #endif
  }

  private static func isFullscreen(_ window: NSObject) -> Bool {
    let mask = (window.value(forKey: "styleMask") as? NSNumber)?.uintValue ?? 0
    return mask & fullScreenMask != 0
  }

  static var isFullscreen: Bool { window.map(isFullscreen) ?? false }

  /// Returns whether the window is now in, or on its way to, the requested state.
  static func setFullscreen(_ on: Bool) -> Bool {
    let toggle = NSSelectorFromString("toggleFullScreen:")
    guard let window, window.responds(to: toggle) else { return false }
    if isFullscreen(window) != on { window.perform(toggle, with: nil) }
    return true
  }
}
