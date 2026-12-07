import os
import subprocess
import sys
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

SCRIPT = Path(__file__).with_name("timestamp-fingerprints.py")
TODAY = "2026-12-06"
YESTERDAY = "2026-12-05"
OLDER = "2026-12-04"


def fingerprint_line(day):
    return (
        f'{{"date":"{day}","count":0,"fingerprint":"{"0" * 64}",'
        f'"redactions":0,"redactions_hash":"{sha256(b"").hexdigest()}"}}\n'
    ).encode("ascii")


class TimestampFingerprintsTest(TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.download = self.root / "fingerprints.jsonl"
        self.download.write_bytes(b"".join(map(fingerprint_line, (OLDER, YESTERDAY, TODAY))))
        self.timestamps = self.root / "timestamps"
        self.timestamps.mkdir()
        self.fake_ots = self.root / "ots"
        self.fake_ots.write_text(
            f"#!{sys.executable}\n"
            "from pathlib import Path\n"
            "import os, sys\n"
            "command, name = sys.argv[-2:]\n"
            "path = Path(name)\n"
            "if command == 'stamp':\n"
            "    from hashlib import sha256\n"
            "    path.with_suffix('.jsonl.ots').write_bytes(sha256(path.read_bytes()).digest())\n"
            "elif command == 'upgrade':\n"
            "    path.with_suffix('.ots.bak').write_bytes(path.read_bytes())\n"
            "    path.write_bytes(b'upgraded')\n"
            "else:\n"
            "    sys.exit(99)\n"
            "sys.exit(1 if command == os.getenv('FAIL_COMMAND') else 0)\n"
        )
        self.fake_ots.chmod(0o755)
        self.yesterday = self.timestamps / f"{YESTERDAY}.jsonl.ots"
        self.older = self.timestamps / f"{OLDER}.jsonl.ots"

    def run_timestamp(self, failure=""):
        return subprocess.run(
            [sys.executable, SCRIPT, self.download, self.timestamps, TODAY],
            env={**os.environ, "PATH": f"{self.root}{os.pathsep}{os.environ['PATH']}",
                 "FAIL_COMMAND": failure},
            capture_output=True,
            text=True,
        )

    def test_stamps_only_todays_exact_line_and_upgrades_yesterday(self):
        self.yesterday.write_bytes(b"pending")
        self.older.write_bytes(b"pending")
        result = self.run_timestamp()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual((self.timestamps / f"{TODAY}.jsonl").read_bytes(), fingerprint_line(TODAY))
        self.assertEqual(
            (self.timestamps / f"{TODAY}.jsonl.ots").read_bytes(),
            sha256(fingerprint_line(TODAY)).digest(),
        )
        self.assertEqual(self.yesterday.read_bytes(), b"upgraded")
        self.assertEqual(self.older.read_bytes(), b"pending")
        self.assertFalse(list(self.timestamps.glob("*.bak")))

    def test_stamp_failure_does_not_publish_a_timestamp(self):
        self.yesterday.write_bytes(b"pending")
        result = self.run_timestamp("stamp")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("ots stamp failed", result.stderr)
        self.assertEqual(list(self.timestamps.iterdir()), [self.yesterday])
        self.assertEqual(self.yesterday.read_bytes(), b"pending")

    def test_upgrade_failure_does_not_publish_a_timestamp_or_replace_yesterday(self):
        self.yesterday.write_bytes(b"pending")
        result = self.run_timestamp("upgrade")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("ots upgrade failed", result.stderr)
        self.assertEqual(list(self.timestamps.iterdir()), [self.yesterday])
        self.assertEqual(self.yesterday.read_bytes(), b"pending")

    def test_missing_current_line_does_not_stamp_older_lines(self):
        self.download.write_bytes(fingerprint_line(YESTERDAY))
        result = self.run_timestamp()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(f"No fingerprint line for {TODAY}", result.stderr)
        self.assertEqual(list(self.timestamps.iterdir()), [])

    def test_today_can_be_stamped_after_yesterday_missed_its_stamp(self):
        result = self.run_timestamp()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(
            {path.name for path in self.timestamps.iterdir()},
            {f"{TODAY}.jsonl", f"{TODAY}.jsonl.ots"},
        )
        result = self.run_timestamp("stamp")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("already has a timestamp", result.stdout)
