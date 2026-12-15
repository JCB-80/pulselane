"""Drive only the Duo simulator selected by the current Codemagic job."""
import json
import os
from pathlib import Path
import subprocess
import time

from duo_check import verify_cycle


class DuoRunner:
    def __init__(self, device, evidence):
        if device["name"] != "iPhone Duo" or not os.getenv("CM_BUILD_ID"):
            raise ValueError("Expected a Codemagic iPhone Duo destination")
        self.udid = device["udid"]
        self.cold_start = device.get("initial_state") == "Shutdown"
        self.evidence = evidence
        self.samples = {}
        self.finished = {}
        self.cache = None

    def prepare(self):
        tools = self.evidence.parent / "idb-bin"
        subprocess.run(["bash", "ios/Scripts/prepare_duo.sh", str(tools)], check=True)
        self.bin = Path(tools.read_text().strip())
        self.boot()
        self.set_angle(0)

    def boot(self):
        # iOS 27 can exit 0 with a terminal migration failure. Do not send an
        # angle command until the actual boot outcome has been inspected.
        for attempt in (1, 2):
            result = subprocess.run(["xcrun", "simctl", "bootstatus", self.udid, "-b"],
                                    stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                    text=True, timeout=210)
            log = result.stdout or ""
            (self.evidence / f"duo-boot-{attempt}.log").write_text(log)
            print(log[-450:], flush=True)
            failed = "Data Migration Failed" in log or "Status=3, isTerminal=YES" in log
            if not failed:
                result.check_returncode()
                return
            if attempt == 2 or not self.cold_start:
                raise ValueError("Duo simulator data migration failed before hinge test")
            # Only our initially shut down simulator on the ephemeral Mac.
            # Never erase the simulator or act on any other device.
            subprocess.run(["xcrun", "simctl", "shutdown", self.udid], check=True, timeout=45)

    def hinge(self, *args):
        cmd = [str(self.bin / "idb"), "--companion-path", str(self.bin / "idb_companion"),
               "hinge", "--udid", self.udid, *args]
        return subprocess.check_output(cmd, timeout=45 if not self.samples else 18, text=True)

    def read_angle(self):
        return json.loads(self.hinge("--json"))["angle"]

    def set_angle(self, target):
        self.hinge(str(target))
        for _ in range(5):
            if abs(self.read_angle() - target) <= 5:
                return
            time.sleep(0.25)
        raise ValueError(f"Duo did not reach {target} degrees")

    def read_frame(self):
        # XCTest installs the app when it starts. Never read a different app or a stale run.
        if not self.cache:
            query = subprocess.run(["xcrun", "simctl", "get_app_container", self.udid,
                                    "com.haman.madhand", "data"], text=True, capture_output=True, timeout=8)
            if query.returncode or not query.stdout.strip():
                return None
            self.cache = Path(query.stdout.strip()) / "Library/Caches"
        try:
            frame = self.cache / "madhand-playback.json"
            if frame.stat().st_mtime < self.started:
                return None
            return json.loads(frame.read_text())
        except FileNotFoundError:
            if not self.cache.is_dir():
                self.cache = None
            return None

    def observe(self, row):
        stage = row["stage"]
        if stage not in (1, 25):
            raise ValueError("Unexpected stage in test fixture")
        frames = self.samples.setdefault(stage, [])
        if frames and row["session"] != frames[0]["session"]:
            raise ValueError("Web content reloaded during the song")
        if row["interrupted"] or row["regressions"] or row["loads"] != 1:
            raise ValueError(f"ST.{stage} lost audio or gameplay continuity")
        if len(frames) == 3:
            if row["progress"] >= 98 and row["combo"] > frames[-1]["combo"]:
                self.finished[stage] = row
            return
        if not row["lanes"] or row["combo"] < 4:
            return
        if frames:
            # Allow the transition and accessibility snapshots to settle, then require new hits.
            if row["elapsed"] - frames[-1]["elapsed"] < 5 or row["combo"] <= frames[-1]["combo"]:
                return
            initial = frames[0]
            if len(frames) == 1 and row["w"] * row["h"] < initial["w"] * initial["h"] * 1.25:
                return
            if len(frames) == 2 and any(abs(row[k] - initial[k]) > 8 for k in ("w", "h")):
                return
        frames.append(dict(row, angle=self.read_angle()))
        (self.evidence / f"duo-stage-{stage}.json").write_text(json.dumps(frames, indent=2))
        if len(frames) < 3:
            self.set_angle(180 if len(frames) == 1 else 0)
        else:
            verify_cycle(stage, frames)

    def run(self, command, root):
        self.started = time.time()
        # Keep both XCTest and the hinge driver on the same UDID. XCTest asserts full clears.
        with subprocess.Popen(command, cwd=root) as process:
            while process.poll() is None:
                row = self.read_frame()
                if row:
                    self.observe(row)
                time.sleep(0.35)
            status = process.wait()
        return subprocess.CompletedProcess(command, status)

    def verify(self):
        for stage in (1, 25):
            verify_cycle(stage, self.samples.get(stage, []))
            if stage not in self.finished:
                raise ValueError(f"ST.{stage} stopped before the final section")
        (self.evidence / "duo-final.json").write_text(json.dumps(self.finished, indent=2))
