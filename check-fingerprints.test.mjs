import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const checker = fileURLToPath(new URL("./check-fingerprints.mjs", import.meta.url));
const emptyRedactionsHash = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
const first = `{"date":"2026-11-01","count":0,"fingerprint":"${"0".repeat(64)}","redactions":0,"redactions_hash":"${emptyRedactionsHash}"}\n`;
const second = `{"date":"2026-11-02","count":1,"fingerprint":"${"a".repeat(64)}","redactions":0,"redactions_hash":"${emptyRedactionsHash}"}\n`;
const redactionsHash = "b".repeat(64);
const withRedactions = second.replace("2026-11-02", "2026-11-03")
  .replace('"redactions":0', '"redactions":1')
  .replace(emptyRedactionsHash, redactionsHash);

function check(t, saved, downloaded) {
  const dir = mkdtempSync(join(process.env.RUNNER_TEMP ?? tmpdir(), "fingerprints-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const savedPath = join(dir, "saved.jsonl");
  const downloadedPath = join(dir, "downloaded.jsonl");
  writeFileSync(savedPath, saved);
  writeFileSync(downloadedPath, downloaded);
  return spawnSync(process.execPath, [checker, savedPath, downloadedPath], { encoding: "utf8" });
}

test("accepts a download with new lines after the saved prefix", (t) => {
  const result = check(t, first, first + second);
  assert.equal(result.status, 0, result.stderr);
});

test("rejects a changed saved line even when the download grows", (t) => {
  const changed = second.replace("2026-11-02", "2026-11-03");
  const later = second.replace("2026-11-02", "2026-11-04");
  const result = check(t, first + second, first + changed + later);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /changed or removed saved lines/);
});

test("rejects a download that drops a saved line", (t) => {
  const result = check(t, first + second, first);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /changed or removed saved lines/);
});

test("accepts an unchanged file and an empty starting copy", (t) => {
  assert.equal(check(t, first, first).status, 0);
  assert.equal(check(t, "", first).status, 0);
  assert.equal(check(t, "", "").status, 0);
});

test("accepts more redaction lines with the same proof record count", (t) => {
  const saved = first + second;
  const later = withRedactions.replace("2026-11-03", "2026-11-04");
  const result = check(t, saved, saved + withRedactions + later);
  assert.equal(result.status, 0, result.stderr);
});

for (const [description, contents] of [
  ["a leading zero in count", second.replace('"count":1', '"count":01')],
  ["extra whitespace", second.replace(',"count"', ', "count"')],
  ["a missing LF", second.trimEnd()],
  ["CRLF", second.replace("\n", "\r\n")],
  ["an extra blank line", "\n" + second],
  ["an impossible date", second.replace("2026-11-02", "2026-11-31")],
  ["uppercase hex", second.replace("aaaa", "AAAA")],
  ["a nonzero fingerprint for zero records", second.replace('"count":1', '"count":0')],
  ["a repeated date", first],
]) {
  test(`rejects ${description}`, (t) => {
    const result = check(t, first, first + contents);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Invalid fingerprint line 2/);
  });
}

for (const [description, contents] of [
  ["old three-field lines", second.replace(/,"redactions":.*(?=})/, "")],
  ["a missing redactions field", second.replace(',"redactions":0', "")],
  ["a missing redactions_hash field", second.replace(`,"redactions_hash":"${emptyRedactionsHash}"`, "")],
  ["redaction fields out of order", second.replace(
    `"redactions":0,"redactions_hash":"${emptyRedactionsHash}"`,
    `"redactions_hash":"${emptyRedactionsHash}","redactions":0`,
  )],
  ["a leading zero in redactions", withRedactions.replace('"redactions":1', '"redactions":01')],
  ["negative redactions", withRedactions.replace('"redactions":1', '"redactions":-1')],
  ["uppercase redaction hash", withRedactions.replace(redactionsHash, redactionsHash.toUpperCase())],
]) {
  test(`rejects ${description}`, (t) => {
    const result = check(t, first, first + contents);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Invalid fingerprint line 2: expected the canonical JSONL form/);
  });
}

test("rejects a nonempty digest for zero redaction lines", (t) => {
  const result = check(t, "", first.replace(emptyRedactionsHash, redactionsHash));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Invalid fingerprint line 1: zero redaction lines require the SHA-256 of empty input/);
});

test("rejects a decreasing redaction count", (t) => {
  const later = second.replace("2026-11-02", "2026-11-04");
  const result = check(t, withRedactions, withRedactions + later);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Invalid fingerprint line 2: redaction line counts must not decrease/);
});

test("rejects different hashes for the same redaction prefix length", (t) => {
  const later = withRedactions.replace("2026-11-03", "2026-11-04")
    .replace(redactionsHash, "c".repeat(64));
  const result = check(t, withRedactions, withRedactions + later);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Invalid fingerprint line 2: the redaction hash changed for the same line count/);
});

test("rejects a decreasing count", (t) => {
  const result = check(t, second, second + first.replace("2026-11-01", "2026-11-03"));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Invalid fingerprint line 2/);
});

test("accepts a later date with the same count", (t) => {
  const result = check(t, second, second + second.replace("2026-11-02", "2026-11-04"));
  assert.equal(result.status, 0, result.stderr);
});

test("rejects different fingerprints for the same count", (t) => {
  const next = second.replace("2026-11-02", "2026-11-03").replace("aaaa", "bbbb");
  const result = check(t, second, second + next);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Invalid fingerprint line 2/);
});
