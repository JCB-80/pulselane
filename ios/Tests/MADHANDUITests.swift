import XCTest

final class MADHANDUITests: XCTestCase {
    @MainActor private lazy var app = XCUIApplication()
    // The host drives the simulated hinge. Phone rotation is a separate check.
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
        if isDuo { app.launchEnvironment["MADHAND_DUO_CHECK"] = "1" }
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
            XCTAssertTrue(exit.isHittable)
            XCTAssertTrue(combo.waitForExistence(timeout: 8))
            capture("stage-25-rotated")
        }
        exit.tap()
        XCTAssertTrue(button("ST.\(stage) PLAY").isHittable)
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
