import Foundation
import WebKit
import AuthenticationServices

/// WKWebView 12 doesn't reliably send a custom-scheme origin in CORS requests.
/// Accept the same league JSON as Android without opening a generic network proxy.
final class LeagueBridge: NSObject, WKScriptMessageHandler {
    private var browser: ASWebAuthenticationSession?
    private weak var hostWindow: UIWindow?
    private let endpoint = URL(string: "https://programs.hamankorea.me/pulselane/api/league")!
    private let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.timeoutIntervalForResource = 2.4
        return URLSession(configuration: config, delegate: RejectRedirects(), delegateQueue: nil)
    }()

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "madhandLeague", message.frameInfo.isMainFrame,
              let webView = message.webView, webView.url?.absoluteString == "madhand://app/index.html",
              let request = message.body as? [String: Any],
              let id = request["id"] as? String, id.range(of: "^[a-z0-9-]{1,48}$", options: .regularExpression) != nil,
              let token = request["token"] as? String,
              token.isEmpty || token.range(of: "^[0-9a-f]{64}$", options: .regularExpression) != nil,
              let body = request["payload"] as? [String: Any], JSONSerialization.isValidJSONObject(body),
              let data = try? JSONSerialization.data(withJSONObject: body), data.count <= 65536 else { return }
        if body["action"] as? String == "app.settings", token.isEmpty,
           let settings = URL(string: UIApplication.openSettingsURLString) {
            UIApplication.shared.open(settings, options: [:]) { [weak webView] ok in
                let data = Data("{\"ok\":true}".utf8).base64EncodedString()
                webView?.evaluateJavaScript("window.madhandReply && window.madhandReply({id:'\(id)',status:\(ok ? 200 : 409),body:'\(data)'})", completionHandler: nil)
            }
            return
        }
        if body["action"] as? String == "auth.browser" {
            guard token.isEmpty, let start = body["start"] as? String,
                  start.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil else { return }
            openSignIn(start, id: id, webView: webView)
            return
        }
        var job = URLRequest(url: endpoint, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 2.4)
        job.httpMethod = "POST"
        job.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if !token.isEmpty { job.setValue("Bearer " + token, forHTTPHeaderField: "Authorization") }
        job.httpBody = data
        session.dataTask(with: job) { [weak webView] data, response, _ in
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let reply: [String: Any] = [
                "id": id, "status": status, "body": data?.base64EncodedString() ?? ""
            ]
            guard let bytes = try? JSONSerialization.data(withJSONObject: reply),
                  let json = String(data: bytes, encoding: .utf8) else { return }
            DispatchQueue.main.async {
                guard let page = webView, page.url?.absoluteString == "madhand://app/index.html" else { return }
                page.evaluateJavaScript("window.madhandReply && window.madhandReply(\(json))", completionHandler: nil)
            }
        }.resume()
    }

    private func openSignIn(_ start: String, id: String, webView: WKWebView) {
        func reply(_ value: String) {
            guard webView.url?.absoluteString == "madhand://app/index.html",
                  let data = try? JSONSerialization.data(withJSONObject: ["ok": true, "ticket": value]) else { return }
            let encoded = data.base64EncodedString()
            webView.evaluateJavaScript("window.madhandReply && window.madhandReply({id:'\(id)', status:200, body:'\(encoded)'})", completionHandler: nil)
        }
        guard browser == nil, let window = webView.window else { reply("error"); return }
        hostWindow = window
        let url = endpoint.appendingPathComponent("auth").appendingPathComponent("open").appendingPathComponent(start)
        let scheme = "com.haman.neonbounce.login"
        let login = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) { [weak self] result, _ in
            DispatchQueue.main.async {
                self?.browser = nil
                guard let url = result, url.scheme == scheme, url.host == "callback",
                      url.path.range(of: "^/([a-f0-9]{64}|cancel|error)$", options: .regularExpression) != nil else {
                    reply("cancel")
                    return
                }
                reply(String(url.path.dropFirst()))
            }
        }
        if #available(iOS 13.0, *) { login.presentationContextProvider = self }
        browser = login
        if !login.start() {
            browser = nil
            reply("error")
        }
    }

    deinit { session.invalidateAndCancel() }
}

@available(iOS 13.0, *)
extension LeagueBridge: ASWebAuthenticationPresentationContextProviding {
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        return hostWindow ?? ASPresentationAnchor()
    }
}

private final class RejectRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}
