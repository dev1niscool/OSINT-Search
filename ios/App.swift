import Foundation
import UIKit
import WebKit

@main
final class App: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = SearchViewController()
        window.makeKeyAndVisible()
        self.window = window
        return true
    }
}

final class SearchViewController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    private var browser: WKWebView!
    private var entry: URL!
    private var pending = Set<String>()

    override func loadView() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.dataDetectorTypes = []
        config.userContentController.add(self, name: "sourceTrace")
        browser = WKWebView(frame: .zero, configuration: config)
        browser.navigationDelegate = self
        browser.uiDelegate = self
        browser.isOpaque = false
        browser.backgroundColor = .systemBackground
        browser.scrollView.contentInsetAdjustmentBehavior = .never
        browser.allowsLinkPreview = false
        view = browser

        guard let entry = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "web") else {
            let message = UILabel()
            message.text = "The installed app is missing its search interface."
            message.textAlignment = .center
            message.numberOfLines = 0
            view = message
            return
        }
        self.entry = entry
        browser.loadFileURL(entry, allowingReadAccessTo: entry.deletingLastPathComponent())
    }

    private func isLocalPage(_ url: URL?) -> Bool {
        guard let url = url, url.isFileURL, let entry = entry else { return false }
        return url.standardizedFileURL.path == entry.standardizedFileURL.path
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if action.targetFrame?.isMainFrame == true && isLocalPage(action.request.url) {
            decisionHandler(.allow)
            return
        }
        decisionHandler(.cancel)
        if action.navigationType == .linkActivated, isLocalPage(action.sourceFrame.request.url),
           let url = action.request.url, url.scheme == "https", url.host != nil, url.user == nil, url.password == nil {
            UIApplication.shared.open(url)
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, isLocalPage(message.frameInfo.request.url),
              let body = message.body as? [String: Any], let id = body["id"],
              id is NSNumber || id is String else { return }
        let key = String(describing: id)
        guard key.utf8.count <= 128, !pending.contains(key) else { return }
        guard pending.count < 8,
              let raw = body["url"] as? String, let accept = body["accept"] as? String,
              let request = ProviderRequest.make(raw, accept: accept) else {
            reply(id, status: 0, text: "The request does not match an available source.")
            return
        }
        pending.insert(key)
        ProviderRequest.start(request) { [weak self] status, text in
            self?.pending.remove(key)
            self?.reply(id, status: status, text: text)
        }
    }

    #if SIMULATOR_CHECK
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard ProcessInfo.processInfo.arguments.contains("--interface-smoke-test") else { return }
        let script = """
            const controls = document.querySelectorAll("#kinds input[type=radio]").length;
            if (controls !== 12 || !document.title || typeof window.SourceTraceReply !== "function" || !window.webkit.messageHandlers.sourceTrace)
                throw Error("Search interface did not load");
            localStorage.setItem("source-trace-smoke", "ok");
            localStorage.removeItem("source-trace-smoke");
            return await new Promise((resolve, reject) => {
                const timer = setTimeout(() => reject(Error("Bridge timed out")), 5000);
                document.addEventListener("source-trace-native-check", event => {
                    clearTimeout(timer);
                    if (event.detail === 0) resolve("ok");
                    else reject(Error("Unexpected bridge reply"));
                }, {once: true});
                window.webkit.messageHandlers.sourceTrace.postMessage({
                    id: "smoke", url: "https://example.invalid/", accept: "application/json"
                });
            });
            """
        webView.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { result in
            let verdict: String
            switch result {
            case .success(let value): verdict = (value as? String == "ok") ? "ok" : "unexpected return"
            case .failure(let error): verdict = error.localizedDescription
            }
            if let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first {
                try? verdict.write(to: folder.appendingPathComponent("smoke-result"), atomically: true, encoding: .utf8)
            }
        }
    }
    #endif

    private func reply(_ id: Any, status: Int, text: String) {
        #if SIMULATOR_CHECK
        if (id as? String) == "smoke", ProcessInfo.processInfo.arguments.contains("--interface-smoke-test") {
            browser.callAsyncJavaScript("document.dispatchEvent(new CustomEvent('source-trace-native-check', {detail: status}))",
                                        arguments: ["status": status], in: nil, in: .page, completionHandler: nil)
        }
        #endif
        browser.callAsyncJavaScript("window.SourceTraceReply(id, status, text)",
                                    arguments: ["id": id, "status": status, "text": text],
                                    in: nil, in: .page, completionHandler: nil)
    }
}
