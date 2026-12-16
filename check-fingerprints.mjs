import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const linePattern = /^\{"date":"(\d{4}-\d{2}-\d{2})","count":(0|[1-9][0-9]*),"fingerprint":"([0-9a-f]{64})","redactions":(0|[1-9][0-9]*),"redactions_hash":"([0-9a-f]{64})"\}$/;
const emptyFingerprint = "0".repeat(64);
const emptyRedactionsHash = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

export function checkFingerprints(saved, downloaded) {
  if (!downloaded.subarray(0, saved.length).equals(saved)) {
    throw new Error("Download changed or removed saved lines.");
  }

  const lines = downloaded.toString("utf8").split("\n");
  if (lines.pop() !== "") {
    throw new Error(`Invalid fingerprint line ${lines.length + 1}: missing final LF.`);
  }

  const checkpoints = [];
  let previousDate = "";
  let previousCount = 0n;
  let previousFingerprint = emptyFingerprint;
  let previousRedactions = 0n;
  let previousRedactionsHash = emptyRedactionsHash;
  for (const [index, line] of lines.entries()) {
    const match = linePattern.exec(line);
    const error = `Invalid fingerprint line ${index + 1}`;
    if (!match) throw new Error(`${error}: expected the canonical JSONL form.`);

    const [, date, countText, fingerprint, redactionsText, redactionsHash] = match;
    const day = new Date(date);
    if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date) {
      throw new Error(`${error}: date does not exist.`);
    }
    const count = BigInt(countText);
    if (date <= previousDate || count < previousCount) {
      throw new Error(`${error}: dates must increase and counts must not decrease.`);
    }
    if (count === previousCount && fingerprint !== previousFingerprint) {
      throw new Error(`${error}: the fingerprint changed for the same count.`);
    }

    const redactions = BigInt(redactionsText);
    if (count === 0n && redactions !== 0n) {
      throw new Error(`${error}: redaction lines require proof records.`);
    }
    if (redactions < previousRedactions) {
      throw new Error(`${error}: redaction line counts must not decrease.`);
    }
    if (redactions === 0n && redactionsHash !== emptyRedactionsHash) {
      throw new Error(`${error}: zero redaction lines require the SHA-256 of empty input.`);
    }
    if (redactions === previousRedactions && redactionsHash !== previousRedactionsHash) {
      throw new Error(`${error}: the redaction hash changed for the same line count.`);
    }

    checkpoints.push({ date, redactions, redactionsHash });
    previousDate = date;
    previousCount = count;
    previousFingerprint = fingerprint;
    previousRedactions = redactions;
    previousRedactionsHash = redactionsHash;
  }
  return checkpoints;
}

const isMain = import.meta.main ?? (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url));
if (isMain) {
  try {
    const [savedPath, downloadedPath] = process.argv.slice(2);
    checkFingerprints(readFileSync(savedPath), readFileSync(downloadedPath));
    console.log("Fingerprint file passed format and prefix validation.");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
