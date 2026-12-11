import assert from "node:assert/strict";
import test from "node:test";

import { assertAppendOnlyMigrationChanges } from "./verify-migration-append-only.mjs";

const base = [
  "20261215150000_previous.sql",
  "20261216100000_orders_realtime_publication.sql",
];

test("accepts no migration changes", () => {
  assert.deepEqual(
    assertAppendOnlyMigrationChanges(base, [], base),
    {
      baseCount: 2,
      latestBaseVersion: "20261216100000",
      added: [],
    },
  );
});

test("accepts a new migration strictly after the latest base version", () => {
  const result = assertAppendOnlyMigrationChanges(
    base,
    [{ status: "A", path: "supabase/migrations/20261217100000_new_feature.sql" }],
    [...base, "20261217100000_new_feature.sql"],
  );
  assert.deepEqual(result.added, ["20261217100000_new_feature.sql"]);
});

test("rejects a new migration timestamp earlier than the latest base version", () => {
  assert.throws(
    () => assertAppendOnlyMigrationChanges(
      base,
      [{ status: "A", path: "supabase/migrations/20261215160000_late_added_old_version.sql" }],
    ),
    /strictly greater than.*20261216100000/,
  );
});

test("rejects a new migration with the same timestamp as an existing migration", () => {
  assert.throws(
    () => assertAppendOnlyMigrationChanges(
      base,
      [{ status: "A", path: "supabase/migrations/20261216100000_duplicate.sql" }],
    ),
    /not append-only/,
  );
});

test("rejects edits to an existing migration", () => {
  assert.throws(
    () => assertAppendOnlyMigrationChanges(
      base,
      [{ status: "M", path: "supabase/migrations/20261216100000_orders_realtime_publication.sql" }],
    ),
    /history is immutable/,
  );
});

test("rejects deletion of an existing migration", () => {
  assert.throws(
    () => assertAppendOnlyMigrationChanges(
      base,
      [{ status: "D", path: "supabase/migrations/20261215150000_previous.sql" }],
    ),
    /history is immutable/,
  );
});

test("rejects migration renames", () => {
  assert.throws(
    () => assertAppendOnlyMigrationChanges(
      base,
      [{
        status: "R100",
        previousPath: "supabase/migrations/20261216100000_orders_realtime_publication.sql",
        path: "supabase/migrations/20261216100000_orders_realtime.sql",
      }],
    ),
    /history is immutable/,
  );
});

test("rejects malformed newly-added SQL migration filenames", () => {
  assert.throws(
    () => assertAppendOnlyMigrationChanges(
      base,
      [{ status: "A", path: "supabase/migrations/new_migration.sql" }],
    ),
    /Invalid migration filename/,
  );
});

test("rejects duplicate timestamps across multiple new migration files", () => {
  assert.throws(
    () => assertAppendOnlyMigrationChanges(
      base,
      [
        { status: "A", path: "supabase/migrations/20261217100000_first.sql" },
        { status: "A", path: "supabase/migrations/20261217100000_second.sql" },
      ],
    ),
    /Duplicate migration version/,
  );
});

test("rejects a base migration missing from the reviewed head", () => {
  assert.throws(
    () => assertAppendOnlyMigrationChanges(base, [], [base[0]]),
    /Base migration is missing/,
  );
});

test("ignores non-SQL documentation files under the migrations directory", () => {
  assert.deepEqual(
    assertAppendOnlyMigrationChanges(
      base,
      [{ status: "M", path: "supabase/migrations/README.md" }],
      base,
    ).added,
    [],
  );
});
