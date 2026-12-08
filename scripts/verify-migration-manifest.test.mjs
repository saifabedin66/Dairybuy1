import assert from "node:assert/strict";
import test from "node:test";

import {
  assertExactMigrationParity,
  compareMigrationPrefix,
  parseMigrationFilenames,
  parseVersionManifest,
} from "./verify-migration-manifest.mjs";

test("parses and sorts valid timestamped migration filenames", () => {
  const migrations = parseMigrationFilenames([
    "20261202000000_second.sql",
    "20261201000000_first.sql",
    "README.md",
  ]);
  assert.deepEqual(migrations.map((item) => item.version), [
    "20261201000000",
    "20261202000000",
  ]);
});

test("rejects malformed SQL migration filenames", () => {
  assert.throws(
    () => parseMigrationFilenames(["not-a-timestamp_migration.sql"]),
    /Invalid migration filename/,
  );
});

test("rejects duplicate migration timestamps even when filenames differ", () => {
  assert.throws(
    () => parseMigrationFilenames([
      "20261201000000_first.sql",
      "20261201000000_second.sql",
    ]),
    /Duplicate migration version/,
  );
});

test("rejects an empty local migration directory", () => {
  assert.throws(() => parseMigrationFilenames(["README.md"]), /No SQL migration files/);
});

test("parses a clean remote migration ledger", () => {
  assert.deepEqual(
    parseVersionManifest("20261201000000\n20261202000000\n"),
    ["20261201000000", "20261202000000"],
  );
});

test("rejects malformed and duplicate remote versions", () => {
  assert.throws(() => parseVersionManifest("20261201000000\nlatest"), /Invalid version/);
  assert.throws(
    () => parseVersionManifest("20261201000000\n20261201000000"),
    /Duplicate version/,
  );
});

test("returns only migrations after an exact remote prefix", () => {
  assert.deepEqual(
    compareMigrationPrefix(
      ["20261201000000", "20261202000000", "20261203000000"],
      ["20261201000000", "20261202000000"],
    ),
    ["20261203000000"],
  );
});

test("accepts an exact migration history match", () => {
  assert.deepEqual(
    compareMigrationPrefix(["20261201000000"], ["20261201000000"]),
    [],
  );
});

test("fails closed when a remote migration is missing or aliased", () => {
  assert.throws(
    () => compareMigrationPrefix(
      ["20261201000000", "20261202000000"],
      ["20261201000000", "20261201999999"],
    ),
    /diverges at position 2/,
  );
});

test("fails closed when exact parity is required but remote is behind", () => {
  assert.throws(
    () => assertExactMigrationParity(
      ["20261201000000", "20261202000000"],
      ["20261201000000"],
    ),
    /behind by 1 migration/,
  );
});

test("accepts exact migration parity", () => {
  assert.equal(
    assertExactMigrationParity(["20261201000000"], ["20261201000000"]),
    true,
  );
});

