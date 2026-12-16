import UIKit
import WebKit
import AVFoundation
#if DEBUG && targetEnvironment(simulator)
import StoreKit
import StoreKitTest
#endif

final class GameViewController: UIViewController, WKNavigationDelegate {
    private var web: WKWebView!
    private var retry: UIButton!
    private var currentLoad: WKNavigation?
    private var sceneActive = true
    private var audioNeedsActivation = false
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
        NotificationCenter.default.addObserver(self, selector: #selector(routeChanged(_:)),
                                               name: AVAudioSession.routeChangeNotification, object: audio)
        loadGame()
        #if DEBUG && targetEnvironment(simulator)
        if ProcessInfo.processInfo.environment["MADHAND_SIM_STORE"] == "1",
           ProcessInfo.processInfo.environment["MADHAND_SIM_TEST"] == "tour" {
            runStoreCheck()
        }
        #endif
    }

    private func configureGame(_ config: WKWebViewConfiguration) {
        #if DEBUG && targetEnvironment(simulator)
        if let fixture = ProcessInfo.processInfo.environment["MADHAND_SIM_TEST"],
           ["tour", "finale"].contains(fixture) {
            // Keep test progress in memory. The league message handler is never installed here.
            config.websiteDataStore = .nonPersistent()
            home = URL(string: "madhand://app/index.html?lang=en&autoplay=1")!
            if let url = Bundle.main.url(forResource: "login-fixture", withExtension: "js", subdirectory: "Web"),
               let script = try? String(contentsOf: url, encoding: .utf8) {
                config.userContentController.addUserScript(WKUserScript(
                    source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
            }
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
        if let region = Locale.current.regionCode, region.range(of: "^[A-Z]{2}$", options: .regularExpression) != nil {
            config.userContentController.addUserScript(WKUserScript(
                source: "window.madhandRegion = '\(region)'", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        config.userContentController.add(LeagueBridge(), name: "madhandLeague")
    }

    override func didReceiveMemoryWarning() {
        super.didReceiveMemoryWarning()
        web?.evaluateJavaScript("window.dispatchEvent(new Event('madhand-memory'))", completionHandler: nil)
    }

    @objc private func loadGame() {
        retry.isHidden = true
        currentLoad = web.load(URLRequest(url: home))
        if currentLoad == nil { retry.isHidden = false }
    }

    @objc private func audioChanged(_ note: Notification) {
        guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
              let kind = AVAudioSession.InterruptionType(rawValue: raw) else { return }
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            if kind == .began {
                self.audioNeedsActivation = true
                self.suspendGame()
            } else if kind == .ended {
                self.restoreAudioSession()
            }
        }
    }

    @objc private func routeChanged(_ note: Notification) {
        guard let raw = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
              AVAudioSession.RouteChangeReason(rawValue: raw) == .oldDeviceUnavailable else { return }
        DispatchQueue.main.async { [weak self] in self?.suspendGame() }
    }

    private func restoreAudioSession() {
        guard audioNeedsActivation, sceneActive else { return }
        do {
            try AVAudioSession.sharedInstance().setActive(true)
            audioNeedsActivation = false
        } catch {
            // Keep the game paused. Web Audio checks the next tap and offers a retry.
            audioNeedsActivation = true
        }
    }

    func pauseScene() {
        sceneActive = false
        web?.evaluateJavaScript("window.dispatchEvent(new Event('madhand-inactive'))", completionHandler: nil)
    }

    func activateScene() {
        sceneActive = true
        restoreAudioSession()
        // Re-enabling the resume key must never start the track automatically.
        web?.evaluateJavaScript("window.dispatchEvent(new Event('madhand-active'))", completionHandler: nil)
    }

    func suspendGame() {
        web?.evaluateJavaScript("window.dispatchEvent(new Event('madhand-suspend'))", completionHandler: nil)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.targetFrame?.isMainFrame == true && action.request.url == home ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard navigation === currentLoad else { return }
        if !sceneActive { pauseScene() }
        // A missing play script can still give the HTML navigation a successful status.
        webView.evaluateJavaScript("Boolean(document.querySelector('#nb-play-btn,.nb-login .nb-welcome'))") { [weak self] result, _ in
            guard let self = self, navigation === self.currentLoad else { return }
            self.retry.isHidden = (result as? Bool) == true
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        guard navigation === currentLoad else { return }
        currentLoad = nil
        retry.isHidden = false
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        guard navigation === currentLoad else { return }
        currentLoad = nil
        retry.isHidden = false
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        currentLoad = nil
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

#if DEBUG && targetEnvironment(simulator)
extension GameViewController {
    private func runStoreCheck() {
        let result = UILabel()
        result.accessibilityIdentifier = "store-check"
        result.isAccessibilityElement = true
        result.textColor = .white
        result.backgroundColor = .black
        result.frame = CGRect(x: 8, y: 72, width: 220, height: 30)
        result.text = "StoreKit"
        view.addSubview(result)
        guard #available(iOS 17.0, *) else { result.text = "Unsupported"; return }
        Task { @MainActor in
            do {
                try await Self.checkLocalStore()
                result.text = "StoreKit passed"
                DispatchQueue.main.asyncAfter(deadline: .now()+5) { result.removeFromSuperview() }
            } catch {
                result.text = "StoreKit failed"
                NSLog("Local StoreKit test failed: %@", String(describing: error))
            }
        }
    }

    @available(iOS 17.0, *)
    @MainActor private static func checkLocalStore() async throws {
        enum Failure: Error { case configuration, receipt, verification, restoration }
        guard let url = Bundle.main.url(forResource: "MADHAND", withExtension: "storekit", subdirectory: "Web")
            else { throw Failure.configuration }
        let session = try SKTestSession(contentsOf: url)
        session.resetToDefaultState()
        session.disableDialogs = true
        session.clearTransactions()
        defer { session.clearTransactions() }

        let item = "nb_remove_ads_forever"
        let gems = "nb_gems_200"
        let permanent = try await session.buyProduct(identifier: item)
        let consumable = try await session.buyProduct(identifier: gems)
        for purchase in [permanent, consumable] {
            guard let proof = await StoreKit.Transaction.latest(for: purchase.productID),
                  case .verified(let verified) = proof, verified.id == purchase.id,
                  verified.environment == .xcode, verified.revocationDate == nil,
                  proof.jwsRepresentation.split(separator: ".").count == 3 else { throw Failure.verification }
            await verified.finish()
        }
        guard let receipt = Bundle.main.appStoreReceiptURL,
              !(try Data(contentsOf: receipt)).isEmpty else { throw Failure.receipt }
        try await AppStore.sync()
        var restored = Set<String>()
        for await proof in StoreKit.Transaction.currentEntitlements {
            guard case .verified(let purchase) = proof, purchase.environment == .xcode,
                  purchase.revocationDate == nil else { throw Failure.verification }
            restored.insert(purchase.productID)
        }
        guard restored == Set([item]) else { throw Failure.restoration }
    }
}
#endif
