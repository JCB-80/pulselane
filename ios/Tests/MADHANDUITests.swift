import XCTest

final class MADHANDUITests: XCTestCase {
    @MainActor private lazy var app = XCUIApplication()
    // Device Hub controls Duo posture. Orientation changes on a phone are a separate check.
    private var isDuo: Bool {
        let environment = ProcessInfo.processInfo.environment
        return environment["SIMULATOR_DEVICE_NAME"] == "iPhone Duo" ||
            environment["SIMULATOR_MODEL_IDENTIFIER"] == "iPhone19,4"
    }

    @MainActor private func capture(_ name: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }

    @discardableResult
    @MainActor private func button(_ label: String, file: StaticString = #filePath, line: UInt = #line) -> XCUIElement {
        let item = app.webViews.firstMatch.buttons.matching(
            NSPredicate(format: "label ==[c] %@", label)
        ).firstMatch
        XCTAssertTrue(item.waitForExistence(timeout: 25), "Missing button \(label)", file: file, line: line)
        return item
    }

    @MainActor private func enter(_ mode: String) {
        continueAfterFailure = false
        app.launchEnvironment["MADHAND_SIM_TEST"] = mode
        app.launch()
        if !isDuo { XCUIDevice.shared.orientation = .portrait }
        let guest = button("Continue as Guest")
        capture("\(mode)-guest")
        guest.tap()
        XCTAssertTrue(button("Tour").isHittable)
    }

    @MainActor private func play(_ stage: String, bpm: Int) {
        let start = button("ST.\(stage) PLAY")
        XCTAssertTrue(start.isHittable)
        start.tap()
        let exit = button("Exit")
        let web = app.webViews.firstMatch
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
        if stage == "25" && !isDuo {
            let previous = web.frame.size
            XCUIDevice.shared.orientation = .landscapeLeft
            let resized = NSPredicate { _, _ in
                let next = web.frame.size
                return next.width > 0 && next.height > 0 &&
                    (abs(previous.width - next.width) > 10 || abs(previous.height - next.height) > 10)
            }
            let changed = XCTNSPredicateExpectation(predicate: resized, object: web)
            XCTAssertEqual(XCTWaiter.wait(for: [changed], timeout: 10), .completed)
            XCTAssertTrue(exit.isHittable)
            XCTAssertTrue(combo.waitForExistence(timeout: 8), "Combo missing after rotation")
            // Sample after the resize: an earlier combo could advance while
            // rotation starts, then remain frozen when the new frame appears.
            let afterResize = Int(combo.label.split(separator: " ").first ?? "") ?? 0
            XCTAssertGreaterThan(afterResize, 0)
            let progressed = NSPredicate { _, _ in
                guard combo.exists,
                      let first = combo.label.split(separator: " ").first,
                      let current = Int(first) else { return false }
                return current > afterResize
            }
            let continued = XCTNSPredicateExpectation(predicate: progressed, object: web)
            XCTAssertEqual(XCTWaiter.wait(for: [continued], timeout: 12), .completed,
                           "Autoplay combo did not advance after rotation")
            capture("stage-25-rotated")
        }
        exit.tap()
        XCTAssertTrue(button("ST.\(stage) PLAY").isHittable)
    }

    @MainActor func testGuestMenusAndFirstRecording() {
        enter("tour")
        capture("tour-lobby")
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
        closeStudio.tap()
        play("01", bpm: 72)
    }

    @MainActor func testHardcoreFinale() {
        enter("finale")
        button("Hardcore").tap()
        XCTAssertTrue(button("ST.25 PLAY").isHittable)
        capture("hardcore-selection")
        play("25", bpm: 222)
    }
}
