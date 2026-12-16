import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { checkFingerprints } from "./check-fingerprints.mjs";

function checkRedactions(saved, downloaded, checkpoints) {
  const hash = createHash("sha256");
  let lineCount = 0n;
  let prefixEnd = 0;
  for (const { date, redactions, redactionsHash } of checkpoints) {
    const prefixStart = prefixEnd;
    while (lineCount < redactions) {
      const lf = downloaded.indexOf(0x0a, prefixEnd);
      if (lf === -1) {
        throw new Error(`Redaction prefix for ${date}: download has fewer than ${redactions} LF-terminated lines.`);
      }
      prefixEnd = lf + 1;
      lineCount++;
    }

    hash.update(downloaded.subarray(prefixStart, prefixEnd));
    if (hash.copy().digest("hex") !== redactionsHash) {
      throw new Error(`Redaction prefix for ${date}: SHA-256 does not match the fingerprint file.`);
    }
  }

  const fixed = downloaded.subarray(0, prefixEnd);
  if (!fixed.subarray(0, saved.length).equals(saved)) {
    throw new Error("Redaction download changed or removed saved lines.");
  }
  return fixed;
}

try {
  const [savedPath, downloadedPath, fingerprintsPath, outputPath] = process.argv.slice(2);
  const checkpoints = checkFingerprints(Buffer.alloc(0), readFileSync(fingerprintsPath));
  const fixed = checkRedactions(readFileSync(savedPath), readFileSync(downloadedPath), checkpoints);
  writeFileSync(outputPath, fixed);
  console.log("Fixed redaction lines passed digest and prefix validation.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
