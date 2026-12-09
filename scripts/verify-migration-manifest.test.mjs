import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

import {
  assertExactMigrationParity,
  compareMigrationPrefix,
  normalizeRemoteAliases,
  parseMigrationFilenames,
  parseRemoteAliasSpecs,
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

test("normalizes a known legacy remote alias for comparison only", () => {
  const aliases = parseRemoteAliasSpecs(["20261127145811=20261127165343"]);
  assert.deepEqual(
    normalizeRemoteAliases(
      ["20261126134053", "20261127145811", "20261130173400"],
      aliases,
    ),
    ["20261126134053", "20261127165343", "20261130173400"],
  );
});

test("leaves a canonical remote version unchanged during alias normalization", () => {
  const aliases = parseRemoteAliasSpecs(["20261127145811=20261127165343"]);
  assert.deepEqual(
    normalizeRemoteAliases(["20261127165343"], aliases),
    ["20261127165343"],
  );
});

test("fails closed when both legacy and canonical remote versions exist", () => {
  const aliases = parseRemoteAliasSpecs(["20261127145811=20261127165343"]);
  assert.throws(
    () => normalizeRemoteAliases(["20261127145811", "20261127165343"], aliases),
    /both alias/,
  );
});

test("rejects malformed or duplicate remote alias mappings", () => {
  assert.throws(() => parseRemoteAliasSpecs(["20261127145811"]), /Invalid remote alias mapping/);
  assert.throws(() => parseRemoteAliasSpecs(["2026=20261127165343"]), /Invalid remote alias mapping/);
  assert.throws(
    () => parseRemoteAliasSpecs(["20261127145811=20261127145811"]),
    /different versions/,
  );
  assert.throws(
    () => parseRemoteAliasSpecs([
      "20261127145811=20261127165343",
      "20261127145811=20261127165344",
    ]),
    /Duplicate remote alias mapping/,
  );
});

const pendingApplyWorkflow = readFileSync(
  new URL("../.github/workflows/production-apply-pending-migrations.yml", import.meta.url),
  "utf8",
);
const firstInstallWorkflow = readFileSync(
  new URL("../.github/workflows/production-db-migrations.yml", import.meta.url),
  "utf8",
);
const parityWorkflow = readFileSync(
  new URL("../.github/workflows/production-incremental-db-migrations.yml", import.meta.url),
  "utf8",
);
const legacyRepairWorkflow = readFileSync(
  new URL("../.github/workflows/reconcile-production-migration-history.yml", import.meta.url),
  "utf8",
);
const devPreviewWorkflow = readFileSync(
  new URL("../.github/workflows/dev-apply-reviewed-pending-migrations.yml", import.meta.url),
  "utf8",
);
const devApplyWorkflow = readFileSync(
  new URL("../.github/workflows/dev-apply-reviewed-migrations.yml", import.meta.url),
  "utf8",
);

test("pending Production apply confirmation description matches its execution gate", () => {
  const describedToken = pendingApplyWorkflow.match(
    /confirm_pending_apply:\s*\n\s*description: "Type ([A-Z0-9-]+)/,
  )?.[1];
  const requiredToken = pendingApplyWorkflow.match(
    /inputs\.confirm_pending_apply == '([^']+)'/,
  )?.[1];
  assert.ok(describedToken, "confirmation description must exist");
  assert.equal(describedToken, requiredToken);
  assert.match(pendingApplyWorkflow, /EXPECTED_PENDING_VERSIONS/);
  assert.match(pendingApplyWorkflow, /environment: production/);
  assert.match(pendingApplyWorkflow, /test "\$remote_count" -gt 0/);
  assert.match(pendingApplyWorkflow, /test "\$public_table_count" -gt 0/);
});

test("first-install workflow is main-only and refuses non-empty targets", () => {
  assert.match(firstInstallWorkflow, /github\.ref == 'refs\/heads\/main'/);
  assert.match(firstInstallWorkflow, /APPLY-FIRST-INSTALL-TO-EMPTY-PRODUCTION/);
  assert.match(firstInstallWorkflow, /migration_count/);
  assert.match(firstInstallWorkflow, /public_table_count/);
  assert.match(firstInstallWorkflow, /environment: production/);
});

test("read-only migration parity workflow requires exact equality and never applies migrations", () => {
  assert.match(parityWorkflow, /--require-exact/);
  assert.doesNotMatch(parityWorkflow, /supabase db push/);
  assert.doesNotMatch(parityWorkflow, /SUPABASE_ACCESS_TOKEN/);
});

test("legacy Production history repair cannot access secrets or write to the database", () => {
  assert.match(legacyRepairWorkflow, /disabled/i);
  assert.match(legacyRepairWorkflow, /exit 1/);
  assert.doesNotMatch(legacyRepairWorkflow, /secrets\./);
  assert.doesNotMatch(legacyRepairWorkflow, /supabase db push|migration repair|psql/);
});

test("production workflows contain no stale fixed migration-count or pending-version assumptions", () => {
  for (const workflow of [
    pendingApplyWorkflow,
    firstInstallWorkflow,
    parityWorkflow,
    legacyRepairWorkflow,
  ]) {
    assert.doesNotMatch(workflow, /Expected (?:67|68|69) (?:reviewed )?migrations?/i);
    assert.doesNotMatch(workflow, /test "\$count" = "(?:67|68|69)"/);
    assert.doesNotMatch(workflow, /20261128090000,20261130210000/);
    assert.doesNotMatch(workflow, /APPLY-ONE-PENDING-MIGRATION|APPLY-TWO-REVIEWED-MIGRATIONS/);
  }
});

test("Dev migration workflow is preview-only, Dev-scoped, and never applies", () => {
  assert.match(devPreviewWorkflow, /secrets\.SUPABASE_DEV_ACCESS_TOKEN/);
  assert.match(devPreviewWorkflow, /secrets\.SUPABASE_DEV_DB_PASSWORD/);
  assert.doesNotMatch(devPreviewWorkflow, /secrets\.SUPABASE_ACCESS_TOKEN/);
  assert.doesNotMatch(devPreviewWorkflow, /secrets\.SUPABASE_DB_PASSWORD/);
  assert.doesNotMatch(devPreviewWorkflow, /wjnzlacgihdihqnrbflx/);
  assert.doesNotMatch(devPreviewWorkflow, /supabase migration repair/);
  assert.doesNotMatch(devPreviewWorkflow, /supabase link/);
  assert.doesNotMatch(devPreviewWorkflow, /--linked/);
  assert.doesNotMatch(devPreviewWorkflow, /db push[^\n]*--yes/);
  assert.match(devPreviewWorkflow, /PREVIEW-DEV-MIGRATIONS/);
  assert.match(devPreviewWorkflow, /refs\/heads\/main/);
  assert.match(devPreviewWorkflow, /--normalize-remote-alias 20261127145811=20261127165343/);
  assert.match(devPreviewWorkflow, /supabase db push --db-url "\$SUPABASE_DB_URL" --dry-run/);
  assert.match(devPreviewWorkflow, /20261127145811_legacy_alias_of_20261127165343\.sql/);
  assert.match(devPreviewWorkflow, /preview_dir="\$RUNNER_TEMP\/dev-migration-preview"/);
});

test("Dev apply workflow is Dev-scoped, main-only, confirmed, and verifies parity", () => {
  assert.match(devApplyWorkflow, /secrets\.SUPABASE_DEV_ACCESS_TOKEN/);
  assert.match(devApplyWorkflow, /secrets\.SUPABASE_DEV_DB_PASSWORD/);
  assert.doesNotMatch(devApplyWorkflow, /secrets\.SUPABASE_ACCESS_TOKEN/);
  assert.doesNotMatch(devApplyWorkflow, /secrets\.SUPABASE_DB_PASSWORD/);
  assert.doesNotMatch(devApplyWorkflow, /wjnzlacgihdihqnrbflx/);
  assert.match(devApplyWorkflow, /APPLY-REVIEWED-DEV-MIGRATIONS/);
  assert.match(devApplyWorkflow, /github\.ref == 'refs\/heads\/main'/);
  assert.match(devApplyWorkflow, /expected_pending_versions/);
  assert.match(devApplyWorkflow, /--normalize-remote-alias 20261127145811=20261127165343/);
  assert.match(
    devApplyWorkflow,
    /supabase migration repair 20261127145811 --status reverted --db-url "\$SUPABASE_DB_URL" --yes/,
  );
  assert.match(
    devApplyWorkflow,
    /supabase migration repair 20261127165343 --status applied --db-url "\$SUPABASE_DB_URL" --yes/,
  );
  assert.match(devApplyWorkflow, /supabase db push --db-url "\$SUPABASE_DB_URL" --dry-run/);
  assert.match(devApplyWorkflow, /supabase db push --db-url "\$SUPABASE_DB_URL" --yes/);
  assert.match(devApplyWorkflow, /--require-exact/);
});
