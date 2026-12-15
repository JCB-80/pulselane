import Foundation
import WebKit

/// Stable origin for WKWebsiteDataStore and the game save. No network or local server.
final class GameAssets: NSObject, WKURLSchemeHandler {
    // Only the configured entry page can have a query (simulator UI tests).
    let entry: URL

    init(entry: URL) {
        self.entry = entry
        super.init()
    }

    private let directory = Bundle.main.resourceURL?.appendingPathComponent("Web", isDirectory: true)
        .resolvingSymlinksInPath()
    private let types = [
        "html": "text/html; charset=utf-8", "css": "text/css; charset=utf-8",
        "js": "application/javascript; charset=utf-8", "png": "image/png", "mp3": "audio/mpeg"
    ]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let root = directory, let url = task.request.url,
              url.scheme == "madhand", url.host == "app", task.request.httpMethod == "GET",
              (url.query == nil || url == entry), let mime = types[url.pathExtension] else {
            task.didFailWithError(URLError(.unsupportedURL))
            return
        }
        let file = root.appendingPathComponent(String(url.path.dropFirst()))
            .standardizedFileURL.resolvingSymlinksInPath()
        guard file.pathComponents.starts(with: root.pathComponents),
              file.pathComponents.count > root.pathComponents.count,
              let data = try? Data(contentsOf: file, options: .mappedIfSafe),
              let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                  headerFields: ["Content-Type": mime, "Content-Length": String(data.count),
                                 "Access-Control-Allow-Origin": "madhand://app",
                                 "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"]) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        // Local, mapped data is delivered within start. No deferred callbacks.
    }
}
