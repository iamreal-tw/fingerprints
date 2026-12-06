"""Stamp the current Taiwan date's validated fingerprint and upgrade yesterday's."""

import argparse
import shutil
import subprocess
from datetime import date, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory


def timestamp_fingerprints(download: Path, timestamps: Path, today: date) -> None:
    line_name = f"{today}.jsonl"
    stamp_name = f"{line_name}.ots"
    yesterday_stamp = timestamps / f"{today - timedelta(days=1)}.jsonl.ots"
    prefix = f'{{"date":"{today}",'.encode("ascii")
    with download.open("rb") as fingerprints:
        line = next((line for line in fingerprints if line.startswith(prefix)), None)
    if line is None:
        raise SystemExit(f"No fingerprint line for {today}.")

    if (timestamps / stamp_name).exists():
        if (timestamps / line_name).read_bytes() != line:
            raise SystemExit(f"Timestamp input differs from the fingerprint line for {today}.")
        print(f"Fingerprint line for {today} already has a timestamp.")
        return

    timestamps.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=timestamps) as temp:
        staging = Path(temp)
        (staging / line_name).write_bytes(line)
        subprocess.run(["ots", "--no-cache", "stamp", line_name], cwd=staging, check=True)

        if yesterday_stamp.exists():
            shutil.copyfile(yesterday_stamp, staging / yesterday_stamp.name)
            subprocess.run(
                ["ots", "--no-cache", "upgrade", yesterday_stamp.name], cwd=staging, check=True
            )
            (staging / yesterday_stamp.name).replace(yesterday_stamp)
        (staging / line_name).replace(timestamps / line_name)
        (staging / stamp_name).replace(timestamps / stamp_name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("download", type=Path, help="Validated fingerprint file")
    parser.add_argument("timestamps", type=Path, help="Directory for daily files and timestamps")
    parser.add_argument("date", type=date.fromisoformat, help="Current date in Taiwan")
    args = parser.parse_args()
    try:
        timestamp_fingerprints(args.download, args.timestamps, args.date)
    except subprocess.CalledProcessError as error:
        raise SystemExit(f"ots {error.cmd[2]} failed with exit status {error.returncode}.") from error
