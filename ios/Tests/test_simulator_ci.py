"""Offline tests of the simulator selection and the evidence gates, no xcodebuild."""
import hashlib
import subprocess
from unittest.mock import patch
import json
import plistlib
import sys
import tempfile
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "Scripts"))
import simulator_ci as ci
from simulator_ci import destinations, validate_summary, verify_app


def device(name, number, available=True):
    return {"name": name, "udid": number, "isAvailable": available}


class SimulatorChecks(unittest.TestCase):
    def test_duo_is_never_replaced_by_a_phone_or_old_runtime(self):
        data = {"devices": {
            "com.apple.CoreSimulator.SimRuntime.iOS-27-0": [device("iPhone Duo", "old")],
            "com.apple.CoreSimulator.SimRuntime.iOS-27-2": [
                device("iPhone 17", "phone"), device("iPhone Duo", "missing", False),
                device("iPad Pro", "tablet")],
        }}
        selected = destinations(data)
        self.assertEqual(selected["phone"]["udid"], "phone")
        self.assertNotIn("duo", selected)

    def test_duo_with_hardware_specific_runtime(self):
        data = {"devices": {
            "com.apple.CoreSimulator.SimRuntime.iOS-27-2-iPhone19-4": [
                device("iPhone Duo", "duo")],
            "com.apple.CoreSimulator.SimRuntime.iOS-27-2": [
                device("iPhone 17", "ordinary")],
        }}
        selected = destinations(data)
        self.assertEqual(selected["duo"]["udid"], "duo")
        self.assertEqual(selected["phone"]["udid"], "ordinary")

    def test_pair_prefers_latest_available_ios(self):
        data = {"devices": {
            "com.apple.CoreSimulator.SimRuntime.iOS-27-1": [device("iPhone Duo", "older")],
            "com.apple.CoreSimulator.SimRuntime.iOS-27-2": [
                device("iPhone Duo", "duo"), device("iPhone 18 Pro", "phone")],
        }}
        selected = destinations(data)
        self.assertEqual(selected["duo"]["udid"], "duo")
        self.assertEqual(selected["phone"]["udid"], "phone")

    def test_device_build_and_corrupted_resources_are_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            app = Path(folder)
            info = dict(CFBundleIdentifier="com.haman.madhand", DTPlatformName="iphoneos")
            (app / "Info.plist").write_bytes(plistlib.dumps(info))
            with self.assertRaises(ValueError):
                verify_app(app)
            info["DTPlatformName"] = "iphonesimulator"
            (app / "Info.plist").write_bytes(plistlib.dumps(info))
            web = app / "Web"
            web.mkdir()
            for name in ("index.html", "madhand.js", "mobile.css"):
                (web / name).write_text("fixture")
            tracks = []
            for stage in range(1, 26):
                data = str(stage).encode()
                filename = f"{stage}.mp3"
                (web / filename).write_bytes(data)
                tracks.append(dict(stage=stage, path=filename, sha256=hashlib.sha256(data).hexdigest()))
            (web / "tracks.json").write_text(json.dumps(tracks))
            verify_app(app)
            (web / "25.mp3").write_bytes(b"changed")
            with self.assertRaises(ValueError):
                verify_app(app)

    def test_failed_xctest_keeps_diagnostics_but_cannot_pass(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            (base / "phone.xcresult").mkdir()
            failed = subprocess.CompletedProcess(["xcodebuild"], 65)
            summary = dict(result="Failed", passedTests=0, failedTests=2, totalTestCount=2,
                           testFailures=[dict(failureText="Missing mode Tour")])
            with patch.object(ci, "DERIVED", base), patch.object(ci, "EVIDENCE", base), \
                    patch.object(ci.subprocess, "run", return_value=failed), \
                    patch.object(ci, "output", return_value=json.dumps(summary)):
                with self.assertRaises((ValueError, subprocess.CalledProcessError)):
                    ci.test_on(["xcodebuild"], "phone", {"udid": "fixture"})
                self.assertEqual(json.loads((base / "phone-summary.json").read_text()), summary)

    def test_partial_or_skipped_ui_tests_do_not_pass(self):
        success = dict(result="Passed", passedTests=2, failedTests=0, skippedTests=0, totalTestCount=2)
        validate_summary(success)
        for change in [dict(passedTests=0), dict(skippedTests=1), dict(failedTests=1),
                       dict(result="Failed"), dict(passedTests=1, totalTestCount=1)]:
            with self.assertRaises(ValueError):
                validate_summary({**success, **change})


if __name__ == "__main__":
    unittest.main()
