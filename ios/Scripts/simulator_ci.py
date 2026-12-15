"""Build the existing MADHAND scheme and require real XCTest results for both simulator models."""
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import subprocess
import sys

from duo_runner import DuoRunner

ROOT = Path(__file__).resolve().parents[2]
DERIVED = ROOT / "ios" / "DerivedData" / "Codemagic"
EVIDENCE = DERIVED / "evidence"


def destinations(inventory):
    selected = {}
    versions = {}
    for key, devices in inventory["devices"].items():
        # Duo can have a hardware-specific runtime, e.g. iOS-27-2-iPhone19-4.
        runtime = re.fullmatch(
            r"com\.apple\.CoreSimulator\.SimRuntime\.iOS-(\d+(?:-\d+)*)(?:-iPhone\d+-\d+)?", key
        )
        if not runtime:
            continue
        version = tuple(map(int, runtime[1].split("-")))
        for device in devices:
            name = device["name"]
            if not device.get("isAvailable") or not name.startswith("iPhone "):
                continue
            model = "duo" if name == "iPhone Duo" else "phone"
            if model == "duo" and version < (27, 1):
                continue
            priority = (version, name == "iPhone 17")
            if model not in selected or priority > versions[model]:
                selected[model] = dict(udid=device["udid"], name=name, runtime=key,
                                       initial_state=device.get("state"))
                versions[model] = priority
    return selected


def validate_summary(summary):
    if (summary.get("result") != "Passed" or summary.get("passedTests", 0) < 2
            or summary.get("failedTests") != 0 or summary.get("skippedTests") != 0
            or summary.get("totalTestCount") != summary.get("passedTests")):
        raise ValueError(f"Expected both UI tests to pass, received {summary}")


def output(*args):
    return subprocess.check_output(args, cwd=ROOT, text=True).strip()


def verify_app(app):
    info = plistlib.loads((app / "Info.plist").read_bytes())
    if info["CFBundleIdentifier"] != "com.haman.madhand" or info["DTPlatformName"] != "iphonesimulator":
        raise ValueError("Unexpected build product")
    web = app / "Web"
    for filename in ("index.html", "madhand.js", "mobile.css"):
        if (web / filename).stat().st_size == 0:
            raise ValueError(f"Empty resource {filename}")
    tracks = json.loads((web / "tracks.json").read_text())
    if [entry["stage"] for entry in tracks] != list(range(1, 26)):
        raise ValueError("Missing stages in app")
    for track in tracks:
        song = web / track["path"]
        if song.suffix != ".mp3" or hashlib.sha256(song.read_bytes()).hexdigest() != track["sha256"]:
            raise ValueError(f"Invalid track {track['stage']}")


def test_on(common, model, device):
    bundle = DERIVED / f"{model}.xcresult"
    # Never reuse old results. Codemagic runs each build in a fresh checkout.
    command = common + ["-destination", "platform=iOS Simulator,id=" + device["udid"],
                        "-parallel-testing-enabled", "NO", "-only-testing:MADHANDUITests",
                        "-resultBundlePath", str(bundle), "test-without-building"]
    if model == "duo":
        driver = DuoRunner(device, EVIDENCE)
        driver.prepare()
        status = driver.run(command, ROOT)
    else:
        status = subprocess.run(command, cwd=ROOT, check=False)
    if not bundle.is_dir():
        raise ValueError(f"Missing XCTest result for {model}")
    screenshots = EVIDENCE / model
    subprocess.run(["xcrun", "xcresulttool", "export", "attachments", "--path", str(bundle),
                    "--output-path", str(screenshots)], check=True)
    # Keep the actual assertion failures and named tests even on xcodebuild exit 65.
    summary = json.loads(output("xcrun", "xcresulttool", "get", "test-results", "summary",
                                "--path", str(bundle)))
    (EVIDENCE / f"{model}-summary.json").write_text(json.dumps(summary, indent=2))
    for failure in summary.get("testFailures", []):
        print(f"{model}: {failure.get('testName', '')} {failure.get('failureText', '')}", flush=True)
    status.check_returncode()
    validate_summary(summary)
    captures = [p for p in screenshots.rglob("*") if p.suffix.lower() in (".png", ".jpg", ".jpeg", ".heic")]
    if len(captures) < 5:
        raise ValueError(f"Missing screenshots for {model}")
    if model == "duo":
        driver.verify()
    return len(captures)


def main():
    if sys.platform != "darwin" or not os.environ.get("CM_BUILD_ID"):
        raise SystemExit("Requires a manually started Codemagic macOS build.")
    EVIDENCE.mkdir(parents=True, exist_ok=False)
    report = {"build_id": os.environ["CM_BUILD_ID"], "commit": output("git", "rev-parse", "HEAD"), "xcode": output("xcodebuild", "-version"),
              "simulator_build": "not_run", "phone": "not_run", "duo": "not_run",
              "duo_rotation": "not_tested", "fold_unfold": "not_tested", "physical_device": "not_tested", "signing": "disabled"}

    def save():
        (EVIDENCE / "run.json").write_text(json.dumps(report, indent=2))
        print(json.dumps(report), flush=True)

    save()
    sdk = output("xcrun", "--sdk", "iphonesimulator", "--show-sdk-version")
    if tuple(map(int, sdk.split("."))) < (27, 1):
        raise SystemExit("Duo coverage requires an iOS 27.1+ simulator SDK")
    devices = destinations(json.loads(output("xcrun", "simctl", "list", "devices", "available", "-j")))
    report["selected"] = devices
    for model in ["phone", "duo"]:
        if model not in devices:
            report[model] = "unavailable"
    save()
    if not devices:
        raise SystemExit("No available iPhone simulator")
    common = ["xcodebuild", "-project", "ios/MADHAND.xcodeproj", "-scheme", "MADHAND",
              "-configuration", "Debug", "-sdk", "iphonesimulator", "-derivedDataPath", str(DERIVED),
              "-quiet", "CODE_SIGN_IDENTITY=", "CODE_SIGNING_ALLOWED=NO", "CODE_SIGNING_REQUIRED=NO",
              "DEVELOPMENT_TEAM="]
    target = next(iter(devices.values()))
    report["simulator_build"] = "building"
    save()
    try:
        subprocess.run(common + ["-destination", "platform=iOS Simulator,id=" + target["udid"],
                                 "build-for-testing"], cwd=ROOT, check=True)
        verify_app(DERIVED / "Build/Products/Debug-iphonesimulator/MADHAND.app")
    except (OSError, subprocess.CalledProcessError, ValueError):
        report["simulator_build"] = "failed"
        save()
        raise
    report["simulator_build"] = "passed"
    save()
    for model, device in devices.items():
        if model == "duo":
            report["fold_unfold"] = "pending"
            save()
        try:
            report[model + "_screenshots"] = test_on(common, model, device)
            report[model] = "passed"
            if model == "duo":
                report["fold_unfold"] = "passed"
        except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError) as exc:
            print(f"{model}: {exc}", file=sys.stderr)
            report[model] = "failed"
            if model == "duo":
                report["fold_unfold"] = "incomplete"
        finally:
            # Free the first simulator's memory on the 8GB runner. This never
            # stops an already-running simulator or another project's device.
            if model == "phone" and device["initial_state"] == "Shutdown" and "duo" in devices:
                try:
                    subprocess.run(["xcrun", "simctl", "shutdown", device["udid"]], check=False, timeout=45)
                except (OSError, subprocess.TimeoutExpired) as exc:
                    print(f"Phone simulator shutdown: {exc}", flush=True)
        save()
    if report["phone"] != "passed" or report["duo"] != "passed":
        raise SystemExit("Incomplete simulator matrix")


if __name__ == "__main__":
    main()
