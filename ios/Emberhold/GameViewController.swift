import UIKit
import WebKit

/// The web game in a full-screen web view, the iPhone half of android/.../MainActivity.java.
/// Its files come out of the app through a scheme of their own, so the game runs offline
/// and its save (localStorage) always belongs to the same address.
final class GameViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private static let home = URL(string: "emberhold://game/index.html")!
    private var web: WKWebView!
    private lazy var store = Store(page: self)
    private lazy var videos = Videos(page: self)
    private let knock: [String: UIImpactFeedbackGenerator] = ["light": .init(style: .light), "medium": .init(style: .medium), "strong": .init(style: .heavy)]

    override var prefersStatusBarHidden: Bool { true }
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }      // the thumb stick reaches the edges

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(named: "Launch")
        let setup = WKWebViewConfiguration()
        setup.setURLSchemeHandler(GameFiles(), forURLScheme: "emberhold")
        setup.mediaTypesRequiringUserActionForPlayback = []
        setup.allowsInlineMediaPlayback = true
        setup.userContentController.add(self, name: "phone")
        setup.userContentController.addUserScript(WKUserScript(source: Self.link(), injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web = WKWebView(frame: view.bounds, configuration: setup)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.isScrollEnabled = false
        web.scrollView.contentInsetAdjustmentBehavior = .never                          // the page keeps clear of the notch itself
        web.allowsLinkPreview = false
        web.navigationDelegate = self
        web.uiDelegate = self
        #if DEBUG
        if #available(iOS 16.4, *) { web.isInspectable = true }
        #endif
        view.addSubview(web)
        web.load(URLRequest(url: Self.home))
    }

    // MARK: - what the page can ask for

    /// The same EmberholdNative the Android app gives the page. Page statistics have no iPhone half: 'none' hides the question.
    private static func link() -> String {
        """
        (() => {
          const ask = (name, value) => window.webkit.messageHandlers.phone.postMessage({ name, value });
          const now = { reminder: \(Reminder.isOn), adChoices: false };
          window.EmberholdNative = {
            now,
            analyticsState: () => 'none', setAnalytics() {}, logEvent() {},
            storeStart: () => ask('storeStart'), buy: id => ask('buy', id), restore: () => ask('restore'),
            storeDone: token => ask('storeDone', token),
            video: () => ask('video'), adChoices: () => now.adChoices, openAdChoices: () => ask('openAdChoices'),
            review: () => ask('review'),
            tap: strength => ask('tap', strength > 40 ? 'strong' : strength > 14 ? 'medium' : 'light'),
            reminder: () => now.reminder, setReminder: on => { now.reminder = !!on; ask('setReminder', !!on); },
          };
          const save = \(keptSave());
          if (save && !localStorage.length) for (const key in save) localStorage.setItem(key, save[key]);
        })();
        """
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let ask = message.body as? [String: Any], let name = ask["name"] as? String else { return }
        let text = ask["value"] as? String ?? ""
        switch name {
        case "storeStart": store.start(); videos.start()
        case "buy": store.buy(text)
        case "restore": store.restore()
        case "storeDone": keepSave(); store.done(text)
        case "video": videos.show()
        case "openAdChoices": videos.openChoices()
        case "tap": knock[text]?.impactOccurred()
        case "review": Review.ask(in: view.window?.windowScene)
        case "setReminder": Reminder.set(ask["value"] as? Bool ?? false) { [weak self] on in
            self?.run("EmberholdNative.now.reminder = \(on); window.dispatchEvent(new Event('focus'))")
        }
        default: break
        }
    }

    /// An answer for js/store.js: a word, or something JSON can hold.
    func say(_ kind: String, _ data: Any) {
        guard let json = try? JSONSerialization.data(withJSONObject: data, options: .fragmentsAllowed),
              let value = String(data: json, encoding: .utf8) else { return }
        run("window.EmberholdStore && EmberholdStore.on('\(kind)', \(value))")
    }

    func adChoices(_ needed: Bool) { run("EmberholdNative.now.adChoices = \(needed)") }

    private func run(_ script: String) { web.evaluateJavaScript(script + "; 0") }

    // MARK: - a second copy of the save

    /// iOS may clear web storage when the phone runs full, so the save is also kept as a file (which the phone's backup includes).
    private static var saveFile: URL {
        let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder.appendingPathComponent("save.json")
    }

    private static func keptSave() -> String {
        guard let data = try? Data(contentsOf: saveFile), (try? JSONSerialization.jsonObject(with: data)) is [String: String],
              let text = String(data: data, encoding: .utf8) else { return "null" }
        return text
    }

    func keepSave() {
        let time = UIApplication.shared.beginBackgroundTask()
        web.evaluateJavaScript("JSON.stringify(localStorage)") { result, _ in
            if let text = result as? String, text.count > 2 { try? text.write(to: Self.saveFile, atomically: true, encoding: .utf8) }
            UIApplication.shared.endBackgroundTask(time)
        }
    }

    // MARK: - web view

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url?.scheme == Self.home.scheme ? .allow : .cancel)   // the game has no links to anywhere else
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.load(URLRequest(url: Self.home)) }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping @MainActor @Sendable () -> Void) {
        let box = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        box.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(box, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping @MainActor @Sendable (Bool) -> Void) {
        let box = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        box.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        box.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        present(box, animated: true)
    }
}

/// Hands the page its files from the app's "web" folder (the same one the Android app ships).
final class GameFiles: NSObject, WKURLSchemeHandler {
    private static let kinds = ["html": "text/html", "js": "text/javascript", "css": "text/css", "png": "image/png",
                                "webp": "image/webp", "woff2": "font/woff2", "txt": "text/plain"]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, let folder = Bundle.main.url(forResource: "web", withExtension: nil) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        let file = folder.appendingPathComponent(url.path).standardizedFileURL
        guard file.path.hasPrefix(folder.standardizedFileURL.path + "/"), let data = try? Data(contentsOf: file),
              let answer = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: [
                  "Content-Type": Self.kinds[file.pathExtension] ?? "application/octet-stream",
                  "Content-Length": String(data.count),
              ]) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        task.didReceive(answer)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}                   // every answer is already complete
}
