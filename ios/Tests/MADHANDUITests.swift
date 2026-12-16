import XCTest
import UIKit

final class MADHANDUITests: XCTestCase {
    @MainActor private lazy var app = XCUIApplication()
    // The host drives the simulated hinge. Phone rotation is a separate check.
    private var isDuo: Bool {
        let environment = ProcessInfo.processInfo.environment
        return environment["SIMULATOR_DEVICE_NAME"] == "iPhone Duo" ||
            environment["SIMULATOR_MODEL_IDENTIFIER"] == "iPhone19,4"
    }

    @MainActor private func capture(_ name: String) {
        var frame = XCUIScreen.main.screenshot()
        // WebKit may expose controls before the first layer is composited.
        if name.hasSuffix("-login") {
            for _ in 0..<12 {
                if hasContent(frame) { break }
                RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.3))
                frame = XCUIScreen.main.screenshot()
            }
            XCTAssertTrue(hasContent(frame), "Blank login screen after WebKit launch")
        }
        let image = XCTAttachment(screenshot: frame)
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }

    @MainActor private func hasContent(_ frame: XCUIScreenshot) -> Bool {
        guard let image = frame.image.cgImage,
              let gray = CGContext(data: nil, width: 32, height: 64, bitsPerComponent: 8,
                                   bytesPerRow: 32, space: CGColorSpaceCreateDeviceGray(),
                                   bitmapInfo: CGImageAlphaInfo.none.rawValue),
              let bytes = gray.data else { return false }
        gray.draw(image, in: CGRect(x: 0, y: 0, width: 32, height: 64))
        let pixels = bytes.assumingMemoryBound(to: UInt8.self)
        return (0..<(32 * 64)).filter { pixels[$0] > 65 }.count > 24
    }

    @discardableResult
    @MainActor private func button(_ label: String, file: StaticString = #filePath, line: UInt = #line) -> XCUIElement {
        let item = app.webViews.firstMatch.buttons.matching(
            NSPredicate(format: "label ==[c] %@", label)
        ).firstMatch
        XCTAssertTrue(item.waitForExistence(timeout: 25), "Missing button \(label)", file: file, line: line)
        return item
    }

    @MainActor private func modeControl(_ label: String) -> XCUIElement {
        // WKWebView represents aria-pressed buttons as Switch on iOS 27.2.
        let toggle = app.webViews.firstMatch.switches.matching(
            NSPredicate(format: "label ==[c] %@", label)
        ).firstMatch
        if toggle.waitForExistence(timeout: 5) { return toggle }
        return button(label)
    }

    @MainActor private func checkControl(_ item: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(item.isHittable, file: file, line: line)
        // The frame is in screen points, after any CSS scaling and safe-area insets.
        let size = item.frame.size
        XCTAssertGreaterThanOrEqual(size.width, 43.5, "Narrow control", file: file, line: line)
        XCTAssertGreaterThanOrEqual(size.height, 43.5, "Short control", file: file, line: line)
    }

    @MainActor private func enter(_ mode: String) {
        continueAfterFailure = false
        app.launchEnvironment["MADHAND_SIM_TEST"] = mode
        if mode == "tour" && !isDuo { app.launchEnvironment["MADHAND_SIM_STORE"] = "1" }
        if isDuo { app.launchEnvironment["MADHAND_DUO_CHECK"] = "1" }
        app.launch()
        if !isDuo { XCUIDevice.shared.orientation = .portrait }
        if mode == "tour" && !isDuo {
            let result = app.staticTexts["store-check"]
            let expectation = XCTNSPredicateExpectation(
                predicate: NSPredicate(format: "label == %@", "StoreKit passed"), object: result)
            XCTAssertEqual(XCTWaiter.wait(for: [expectation], timeout: 40), .completed)
            capture("store-receipt-restore")
        }
        let notice = button("Continue")
        checkControl(notice)
        capture("\(mode)-access")
        notice.tap()
        let login = button("Sign in with Apple")
        checkControl(login)
        capture("\(mode)-login")
        login.tap()
        let field = app.webViews.firstMatch.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        XCTAssertFalse(button("Start playing").isEnabled)
        capture("\(mode)-nickname")
        field.tap()
        field.typeText("Rhythm\n")
        XCTAssertTrue(button("ST.01 PLAY").isHittable)
    }

    @MainActor private func play(_ stage: String, bpm: Int) {
        let start = button("ST.\(stage) PLAY")
        checkControl(start)
        start.tap()
        let exit = button("Exit")
        checkControl(exit)
        let web = app.webViews.firstMatch
        let outer = web.frame.size
        XCTAssertTrue(web.staticTexts["\(bpm) BPM"].waitForExistence(timeout: 10))
        // The combo is driven by the recording clock, not a fixed screenshot delay.
        let combo = web.staticTexts.matching(NSPredicate(format: "label MATCHES %@", "^[1-9][0-9]* COMBO$")).firstMatch
        XCTAssertTrue(combo.waitForExistence(timeout: 20), "No advancing audio / chart combo")
        capture("stage-\(stage)-playing")
        let firstCombo = combo.label
        let advancing = web.staticTexts.matching(NSPredicate(
            format: "label MATCHES %@ AND label != %@", "^[1-9][0-9]* COMBO$", firstCombo
        )).firstMatch
        XCTAssertTrue(advancing.waitForExistence(timeout: 10), "Combo stopped at \(firstCombo)")
        if isDuo {
            checkDuoCycle(stage, outer: outer)
            return
        }
        if stage == "01" { checkManualResume(combo) }
        if stage == "25" {
            let previous = web.frame.size
            XCUIDevice.shared.orientation = .landscapeLeft
            let resized = NSPredicate { _, _ in
                let next = web.frame.size
                return next.width > 0 && next.height > 0 &&
                    (abs(previous.width - next.width) > 10 || abs(previous.height - next.height) > 10)
            }
            let changed = XCTNSPredicateExpectation(predicate: resized, object: web)
            XCTAssertEqual(XCTWaiter.wait(for: [changed], timeout: 10), .completed)
            checkControl(exit)
            XCTAssertTrue(combo.waitForExistence(timeout: 8))
            capture("stage-25-rotated")
        }
        exit.tap()
        XCTAssertTrue(button("ST.\(stage) PLAY").isHittable)
    }

    // The Duo run must stay uninterrupted so the host can verify a single full song.
    @MainActor private func checkManualResume(_ combo: XCUIElement) {
        XCUIDevice.shared.press(.home)
        XCTAssertTrue(app.wait(for: .runningBackground, timeout: 3) || app.state == .runningBackgroundSuspended)
        app.activate()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10))
        let resume = button("Resume")
        checkControl(resume)
        let held = combo.label
        let moved = NSPredicate(format: "label != %@", held)
        let unexpected = XCTNSPredicateExpectation(predicate: moved, object: combo)
        unexpected.isInverted = true
        // More than two beats at 72 BPM. No input should be accepted until the tap.
        XCTAssertEqual(XCTWaiter.wait(for: [unexpected], timeout: 2.5), .completed)
        capture("stage-01-resume")
        resume.tap()
        let continued = XCTNSPredicateExpectation(predicate: moved, object: combo)
        XCTAssertEqual(XCTWaiter.wait(for: [continued], timeout: 12), .completed)
        let before = Int(held.components(separatedBy: " ")[0]) ?? 0
        let after = Int(combo.label.components(separatedBy: " ")[0]) ?? 0
        XCTAssertGreaterThan(before, 0)
        XCTAssertGreaterThan(after, before)
        XCTAssertFalse(resume.exists)
        capture("stage-01-resumed")
    }

    @MainActor private func checkDuoCycle(_ stage: String, outer: CGSize) {
        let web = app.webViews.firstMatch
        XCTAssertGreaterThan(outer.width * outer.height, 0)
        for opened in [true, false] {
            let layout = NSPredicate { _, _ in
                let size = web.frame.size
                if opened { return size.width * size.height > outer.width * outer.height * 1.25 }
                return abs(size.width - outer.width) < 9 && abs(size.height - outer.height) < 9
            }
            let changed = XCTNSPredicateExpectation(predicate: layout, object: web)
            XCTAssertEqual(XCTWaiter.wait(for: [changed], timeout: 32), .completed)
            XCTAssertTrue(button("Exit").isHittable)
            capture("stage-\(stage)-" + (opened ? "opened" : "closed"))
        }
        let result = web.staticTexts["ALL PERFECT"]
        XCTAssertTrue(result.waitForExistence(timeout: stage == "01" ? 400 : 135),
                      "No uninterrupted full clear after changing displays")
        capture("stage-\(stage)-result")
    }

    @MainActor func testNicknameMenusAndFirstRecording() {
        enter("tour")
        capture("tour-lobby")
        play("01", bpm: 72)
        if isDuo { return }
        checkControl(modeControl("Tour"))
        button("Settings").tap()
        let closeSettings = button("Close")
        capture("settings")
        closeSettings.tap()
        button("Rank").tap()
        let closeRank = button("Close")
        capture("local-records")
        closeRank.tap()
        button("Shop").tap()
        button("Open studio").tap()
        let closeStudio = button("Close")
        capture("studio")
        checkControl(closeStudio)
        closeStudio.tap()
    }

    @MainActor func testHardcoreFinale() {
        enter("finale")
        let hardcore = modeControl("Hardcore")
        checkControl(hardcore)
        hardcore.tap()
        XCTAssertTrue(button("ST.25 PLAY").isHittable)
        capture("hardcore-selection")
        play("25", bpm: 222)
    }
}
