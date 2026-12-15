"""Local checks of the evidence rules. No simulator or audio hardware is used."""
import sys
import subprocess
import unittest
import os
from tempfile import TemporaryDirectory
from unittest.mock import patch
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'Scripts'))
from duo_check import verify_cycle
from duo_runner import DuoRunner


class DuoChecks(unittest.TestCase):
    def setUp(self):
        self.samples = [
            dict(stage=1, bpm=72, elapsed=t, audio=t, progress=t, combo=t, score=300*t,
                 session="r1", loads=1, interrupted=False, regressions=0, lanes=True,
                 w=w, h=h, angle=angle)
            for t, w, h, angle in [(5, 466, 678, 0), (10, 890, 626, 179), (15, 466, 678, 1)]
        ]

    @patch.dict(os.environ, {"CM_BUILD_ID": "fixture"})
    def test_boot_rejects_migration_failure_even_when_process_exits_zero(self):
        failed = "Status=3, isTerminal=YES, Elapsed=01:26.\nData Migration Failed"
        passed = "Status=4294967295, isTerminal=YES\nFinished"
        def result(log):
            return subprocess.CompletedProcess([], 0, stdout=log)
        with TemporaryDirectory() as path:
            runner = DuoRunner({"name": "iPhone Duo", "udid": "fixture", "initial_state":"Shutdown"}, Path(path))
            with patch("duo_runner.subprocess.run", side_effect=[result(failed),result(""),result(passed)]) as run:
                runner.boot()
                self.assertEqual([call.args[0][2] for call in run.call_args_list],
                                 ["bootstatus", "shutdown", "bootstatus"])
                self.assertTrue(all(call.args[0][3] == "fixture" for call in run.call_args_list))
            with patch("duo_runner.subprocess.run", side_effect=[result(failed),result(""),result(failed)]):
                with self.assertRaisesRegex(ValueError, "migration"):
                    runner.boot()
            existing = DuoRunner({"name":"iPhone Duo", "udid":"existing", "initial_state":"Booted"}, Path(path))
            with patch("duo_runner.subprocess.run", return_value=result(failed)) as run:
                with self.assertRaisesRegex(ValueError, "migration"):
                    existing.boot()
                run.assert_called_once()

    def test_closed_open_closed_normal_play(self):
        verify_cycle(1, self.samples)

    def test_angle_and_viewport_are_both_required(self):
        for change in [dict(w=466, h=678), dict(angle=0), dict(angle=None), dict(angle=120)]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                verify_cycle(1, [self.samples[0], self.samples[1] | change, self.samples[2]])

    def test_resized_browser_never_counts_as_a_real_fold(self):
        frames = [{k: v for k, v in row.items() if k != 'angle'} for row in self.samples]
        verify_cycle(1, frames, viewport_only=True)
        with self.assertRaises(ValueError):
            verify_cycle(1, frames)

    @patch.dict(os.environ, {'CM_BUILD_ID': 'local-fixture'})
    def test_driver_requires_both_recordings_and_fresh_measurements(self):
        with TemporaryDirectory() as path:
            with self.assertRaises(ValueError):
                DuoRunner({'name': 'iPhone 17', 'udid': 'fixture'}, Path(path))
            runner = DuoRunner({'name': 'iPhone Duo', 'udid': 'fixture'}, Path(path))
            transitions = []
            runner.set_angle = transitions.append
            measurements = iter([0, 180, 0, 1, 179, 1])
            runner.read_angle = lambda: next(measurements)
            for stage, bpm in [(25, 222), (1, 72)]:
                for frame in self.samples:
                    # Test fixture data has no angle. Only the driver's readback can supply it.
                    row = dict(frame, stage=stage, bpm=bpm, session=str(stage))
                    del row['angle']
                    runner.observe(row)
                    runner.observe(row)
                with self.assertRaises(ValueError):
                    runner.verify()  # a cycle alone does not prove playback continued to the end
                runner.observe(dict(row, elapsed=60, audio=60, progress=99.5, score=50000, combo=75))
            runner.verify()
            with self.assertRaises(ValueError):
                runner.observe(dict(row, session='reloaded', progress=25))
            self.assertEqual(transitions, [180, 0, 180, 0])

    def test_game_must_continue_in_same_session(self):
        for change in [dict(progress=10), dict(score=3000), dict(combo=10), dict(audio=10),
                       dict(interrupted=True), dict(loads=2), dict(regressions=1), dict(lanes=False),
                       dict(audio=12), dict(session='r2'), dict(bpm=222), dict(stage=25), dict(w=872)]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                verify_cycle(1, self.samples[:2] + [self.samples[2] | change])


if __name__ == '__main__':
    unittest.main()
