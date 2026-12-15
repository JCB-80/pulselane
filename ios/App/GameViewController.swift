import UIKit
import WebKit
import AVFoundation

final class GameViewController: UIViewController, WKNavigationDelegate {
    private var web: WKWebView!
    private var retry: UIButton!
    private var home = URL(string: "madhand://app/index.html")!
    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 3/255, green: 4/255, blue: 10/255, alpha: 1)
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        configureGame(config)
        config.setURLSchemeHandler(GameAssets(entry: home), forURLScheme: "madhand")

        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.backgroundColor = .clear
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.isScrollEnabled = false
        web.scrollView.isMultipleTouchEnabled = true
        web.scrollView.bounces = false
        web.isMultipleTouchEnabled = true
        web.allowsBackForwardNavigationGestures = false
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)

        retry = UIButton(type: .system)
        retry.setTitle(NSLocalizedString("reload", comment: "Reload after WebKit failure"), for: .normal)
        retry.setTitleColor(.white, for: .normal)
        retry.backgroundColor = UIColor(red: 0.07, green: 0.16, blue: 0.29, alpha: 1)
        retry.layer.cornerRadius = 12
        retry.translatesAutoresizingMaskIntoConstraints = false
        retry.addTarget(self, action: #selector(loadGame), for: .touchUpInside)
        view.addSubview(retry)

        // Keep the same web process and audio context as the display changes.
        let guide = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: guide.topAnchor),
            web.bottomAnchor.constraint(equalTo: guide.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: guide.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: guide.trailingAnchor),
            retry.centerXAnchor.constraint(equalTo: guide.centerXAnchor),
            retry.centerYAnchor.constraint(equalTo: guide.centerYAnchor),
            retry.widthAnchor.constraint(equalToConstant: 220),
            retry.heightAnchor.constraint(equalToConstant: 52)
        ])

        let audio = AVAudioSession.sharedInstance()
        try? audio.setCategory(.playback, mode: .default)
        NotificationCenter.default.addObserver(self, selector: #selector(audioChanged(_:)),
                                               name: AVAudioSession.interruptionNotification, object: audio)
        loadGame()
    }

    private func configureGame(_ config: WKWebViewConfiguration) {
        #if DEBUG && targetEnvironment(simulator)
        if let fixture = ProcessInfo.processInfo.environment["MADHAND_SIM_TEST"],
           ["tour", "finale"].contains(fixture) {
            // Keep test progress in memory. The league message handler is never installed here.
            config.websiteDataStore = .nonPersistent()
            home = URL(string: "madhand://app/index.html?lang=en&autoplay=1")!
            if ProcessInfo.processInfo.environment["MADHAND_DUO_CHECK"] == "1",
               let url = Bundle.main.url(forResource: "duo-probe", withExtension: "js", subdirectory: "Web"),
               let script = try? String(contentsOf: url, encoding: .utf8) {
                config.userContentController.add(PlaybackProbe(), name: "madhandPlayback")
                config.userContentController.addUserScript(WKUserScript(
                    source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
            }
            if fixture == "finale" {
                let progress = """
                    localStorage.setItem("neon_bounce_overdrive_save_v1", JSON.stringify({
                        clearedStages: Array.from({length: 24}, (_, i) => i + 1),
                        unlockedHitEffects: ["neon_ring", "stellar_wings"],
                        equippedHitEffect: "stellar_wings",
                        unlockedPerformancePacks: ["lumina_veil"],
                        equippedPerformancePack: "lumina_veil"
                    }));
                    """
                config.userContentController.addUserScript(WKUserScript(
                    source: progress, injectionTime: .atDocumentStart, forMainFrameOnly: true))
            }
            return
        }
        #endif
        config.userContentController.add(LeagueBridge(), name: "madhandLeague")
    }

    @objc private func loadGame() {
        retry.isHidden = true
        web.load(URLRequest(url: home))
    }

    @objc private func audioChanged(_ note: Notification) {
        guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
              AVAudioSession.InterruptionType(rawValue: raw) == .began else { return }
        DispatchQueue.main.async { [weak self] in self?.suspendGame() }
    }

    func suspendGame() {
        web?.evaluateJavaScript("window.dispatchEvent(new Event('madhand-suspend'))", completionHandler: nil)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.targetFrame?.isMainFrame == true && action.request.url == home ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        // A missing play script can still give the HTML navigation a successful status.
        webView.evaluateJavaScript("Boolean(document.querySelector('#nb-play-btn'))") { [weak self] result, _ in
            self?.retry.isHidden = (result as? Bool) == true
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { retry.isHidden = false }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { retry.isHidden = false }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        // Never replay a purchase, league settlement, or a song automatically.
        retry.isHidden = false
    }
}

#if DEBUG && targetEnvironment(simulator)
/// The host observes the simulator's own cache via simctl. No accounts, device IDs or player data.
private final class PlaybackProbe: NSObject, WKScriptMessageHandler {
    private let writes = DispatchQueue(label: "madhand.ui-test.playback")
    private let destination = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)
        .first?.appendingPathComponent("madhand-playback.json")

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let url = destination,
              let row = message.body as? [String: Any],
              let data = try? JSONSerialization.data(withJSONObject: row), data.count < 4096 else { return }
        writes.async {
            do { try data.write(to: url, options: .atomic) }
            catch { NSLog("Could not export test playback sample: %@", error.localizedDescription) }
        }
    }
}
#endif
