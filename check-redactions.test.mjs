import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const checker = fileURLToPath(new URL("./check-redactions.mjs", import.meta.url));
const first = '{"date":"2026-12-07","action":"redact","seq":1,"platform":"threads","reason":"law","kind":"first"}\n';
const second = '{"date":"2026-12-07","action":"redact","seq":2,"platform":"threads","reason":"law","kind":"refresh"}\n';
const tail = '{"date":"2026-12-08","action":"restore","seq":1,"platform":"threads","reason":"error"}\n';

function fingerprint(day, redactions, prefix) {
  return JSON.stringify({
    date: `2026-12-${day}`,
    count: 2,
    fingerprint: "a".repeat(64),
    redactions,
    redactions_hash: createHash("sha256").update(prefix).digest("hex"),
  }) + "\n";
}

function check(t, saved, downloaded, fingerprints) {
  const dir = mkdtempSync(join(process.env.RUNNER_TEMP ?? tmpdir(), "redactions-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const savedPath = join(dir, "saved.jsonl");
  const downloadedPath = join(dir, "downloaded.jsonl");
  const fingerprintsPath = join(dir, "fingerprints.jsonl");
  const outputPath = join(dir, "checked.jsonl");
  writeFileSync(savedPath, saved);
  writeFileSync(downloadedPath, downloaded);
  writeFileSync(fingerprintsPath, fingerprints);
  const result = spawnSync(process.execPath, [checker, savedPath, downloadedPath, fingerprintsPath, outputPath],
    { encoding: "utf8" });
  return {
    status: result.status,
    stderr: result.stderr,
    output: existsSync(outputPath) ? readFileSync(outputPath) : null,
  };
}

test("writes an empty file for zero fixed lines even if a tail exists", (t) => {
  const result = check(t, "", first, fingerprint("07", 0, ""));
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.output, Buffer.alloc(0));
});

test("copies the original bytes through the latest fixed line and omits the tail", (t) => {
  const fingerprints = fingerprint("07", 1, first) + fingerprint("08", 2, first + second);
  const result = check(t, first, first + second + tail, fingerprints);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.output, Buffer.from(first + second));
});

test("accepts repeated fingerprints for the same saved redaction prefix", (t) => {
  const result = check(t, first, first, fingerprint("07", 1, first) + fingerprint("08", 1, first));
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.output, Buffer.from(first));
});

test("rejects changes to saved bytes even when the new digest matches", (t) => {
  const changed = first.replace('"seq":1', '"seq":2');
  const result = check(t, first, changed, fingerprint("07", 1, changed));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /changed or removed saved lines/);
  assert.equal(result.output, null);
});

test("rejects dropping saved lines even when the shorter digest matches", (t) => {
  const result = check(t, first + second, first, fingerprint("07", 1, first));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /changed or removed saved lines/);
  assert.equal(result.output, null);
});

test("rejects a source with too few complete lines", (t) => {
  const fingerprints = fingerprint("07", 2, first + second);
  for (const downloaded of [first, first + second.trimEnd()]) {
    const result = check(t, first, downloaded, fingerprints);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /fewer than 2 LF-terminated lines/);
    assert.equal(result.output, null);
  }
});

test("rejects a digest mismatch in the fixed prefix", (t) => {
  const result = check(t, "", first.replace("\n", "\r\n"), fingerprint("07", 1, first));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /2026-12-07: SHA-256 does not match/);
  assert.equal(result.output, null);
});

test("rejects a mismatch at an earlier fingerprint even if the latest digest matches", (t) => {
  const fingerprints = fingerprint("07", 1, second) + fingerprint("08", 2, first + second);
  const result = check(t, "", first + second, fingerprints);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /2026-12-07: SHA-256 does not match/);
  assert.equal(result.output, null);
});
