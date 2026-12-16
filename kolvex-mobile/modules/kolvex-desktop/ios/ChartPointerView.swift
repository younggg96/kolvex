import ExpoModulesCore
import UIKit

/// Reports what React Native does not deliver on iOS and Mac Catalyst: a hovering pointer,
/// wheel and trackpad scrolling, trackpad magnification, and keys. Clicks and drags still go
/// to the React Native views inside it.
final class ChartPointerView: ExpoView, UIGestureRecognizerDelegate {
  let onPointer = EventDispatcher()
  let onScroll = EventDispatcher()
  let onMagnify = EventDispatcher()
  let onKey = EventDispatcher()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)

    let hover = UIHoverGestureRecognizer(target: self, action: #selector(hovered))
    let scroll = UIPanGestureRecognizer(target: self, action: #selector(scrolled))
    scroll.allowedScrollTypesMask = .all
    // No touches or clicks: those stay with React Native.
    scroll.allowedTouchTypes = []
    let magnify = UIPinchGestureRecognizer(target: self, action: #selector(magnified))
    magnify.allowedTouchTypes = []
    let click = UITapGestureRecognizer(target: self, action: #selector(clicked))

    for recognizer in [hover, scroll, magnify, click] {
      recognizer.cancelsTouchesInView = false
      recognizer.delaysTouchesEnded = false
      recognizer.delegate = self
      addGestureRecognizer(recognizer)
    }
    focusEffect = nil
  }

  func gestureRecognizer(
    _ recognizer: UIGestureRecognizer,
    shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
  ) -> Bool { true }

  // MARK: Pointer

  @objc private func hovered(_ recognizer: UIHoverGestureRecognizer) {
    let point = recognizer.location(in: self)
    switch recognizer.state {
    case .began:
      // Typing in the search box must survive the pointer crossing the chart.
      if !(UIResponder.currentFirst is UITextInput) { becomeFirstResponder() }
      onPointer(["x": point.x, "y": point.y, "inside": true])
    case .changed:
      onPointer(["x": point.x, "y": point.y, "inside": true])
    case .ended, .cancelled, .failed:
      onPointer(["x": point.x, "y": point.y, "inside": false])
    default: break
    }
  }

  @objc private func clicked(_ recognizer: UITapGestureRecognizer) {
    becomeFirstResponder()
  }

  @objc private func scrolled(_ recognizer: UIPanGestureRecognizer) {
    let phase: String
    switch recognizer.state {
    case .began: phase = "began"
    case .changed: phase = "changed"
    case .ended, .cancelled, .failed: phase = "ended"
    default: return
    }
    let point = recognizer.location(in: self)
    let delta = recognizer.translation(in: self)
    recognizer.setTranslation(.zero, in: self)
    onScroll(["x": point.x, "y": point.y, "dx": delta.x, "dy": delta.y, "phase": phase])
  }

  @objc private func magnified(_ recognizer: UIPinchGestureRecognizer) {
    guard recognizer.state == .began || recognizer.state == .changed else { return }
    let point = recognizer.location(in: self)
    onMagnify(["x": point.x, "y": point.y, "scale": recognizer.scale])
    recognizer.scale = 1
  }

  // MARK: Keys

  override var canBecomeFirstResponder: Bool { true }

  /// Nothing reaches the chart while a menu or dialog is open over it.
  private var covered: Bool {
    var responder: UIResponder? = next
    while let current = responder {
      if let controller = current as? UIViewController,
        controller.presentedViewController != nil
      {
        return true
      }
      responder = current.next
    }
    return window?.rootViewController?.presentedViewController != nil
  }

  private static let keys: [(String, UIKeyModifierFlags, String)] = [
    (UIKeyCommand.inputLeftArrow, [], "left"),
    (UIKeyCommand.inputRightArrow, [], "right"),
    (UIKeyCommand.inputEscape, [], "escape"),
    (UIKeyCommand.inputDelete, [], "delete"),
    ("\u{8}", [], "delete"),
    (" ", [], "space"),
    ("=", [], "in"),
    ("=", .shift, "in"),
    ("+", [], "in"),
    ("-", [], "out"),
    ("0", [], "reset"),
  ]

  private lazy var commands: [UIKeyCommand] = Self.keys.map { input, modifiers, name in
    let command = UIKeyCommand(
      title: "", action: #selector(pressed), input: input, modifierFlags: modifiers,
      propertyList: name)
    command.wantsPriorityOverSystemBehavior = true
    return command
  }

  override var keyCommands: [UIKeyCommand]? { covered ? nil : commands }

  @objc private func pressed(_ command: UIKeyCommand) {
    guard let name = command.propertyList as? String else { return }
    onKey(["key": name])
  }

  /// The Edit menu's ⌘Z arrives through the responder chain.
  @objc(undo:) func undoDrawing(_ sender: Any?) {
    if !covered { onKey(["key": "undo"]) }
  }
}

extension UIResponder {
  private static weak var found: UIResponder?

  /// The responder that currently receives keys, if any.
  fileprivate static var currentFirst: UIResponder? {
    found = nil
    UIApplication.shared.sendAction(
      #selector(kolvexReportFirst), to: nil, from: nil, for: nil)
    return found
  }

  @objc private func kolvexReportFirst() { UIResponder.found = self }
}
