#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { readdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { parseMigrationFilenames } from "./verify-migration-manifest.mjs";

const MIGRATIONS_PATH = "supabase/migrations";

export function assertAppendOnlyMigrationChanges(baseFilenames, changes, headFilenames = null) {
  const base = parseMigrationFilenames(baseFilenames);
  const baseVersions = new Set(base.map(({ version }) => version));
  const latestBaseVersion = base.at(-1).version;
  const addedFilenames = [];

  for (const change of changes) {
    const paths = [change.path, change.previousPath].filter(Boolean);
    if (!paths.some((filePath) => filePath.endsWith(".sql"))) continue;

    if (change.status !== "A") {
      throw new Error(
        `Applied migration history is immutable: ${change.status} ${paths.join(" -> ")}. Never edit, delete, or rename an existing migration; add a new migration instead.`,
      );
    }

    const filename = path.posix.basename(change.path);
    const parsed = parseMigrationFilenames([filename])[0];
    if (baseVersions.has(parsed.version) || parsed.version <= latestBaseVersion) {
      throw new Error(
        `New migration ${filename} is not append-only. Its version must be strictly greater than the base chain's latest version ${latestBaseVersion}.`,
      );
    }
    addedFilenames.push(filename);
  }

  if (headFilenames) {
    const head = parseMigrationFilenames(headFilenames);
    const headNames = new Set(head.map(({ filename }) => filename));
    for (const migration of base) {
      if (!headNames.has(migration.filename)) {
        throw new Error(
          `Base migration is missing from the reviewed head: ${migration.filename}. Existing migration files must remain unchanged.`,
        );
      }
    }
  }

  // Also rejects duplicate timestamps among multiple newly-added files.
  parseMigrationFilenames([...base.map(({ filename }) => filename), ...addedFilenames]);

  return {
    baseCount: base.length,
    latestBaseVersion,
    added: addedFilenames.sort(),
  };
}

function parseNameStatusZ(output) {
  const fields = output.split("\0");
  const changes = [];
  for (let index = 0; index < fields.length;) {
    const status = fields[index++];
    if (!status) continue;
    if (status.startsWith("R") || status.startsWith("C")) {
      const previousPath = fields[index++];
      const nextPath = fields[index++];
      changes.push({ status, previousPath, path: nextPath });
    } else {
      changes.push({ status, path: fields[index++] });
    }
  }
  return changes;
}

function git(args) {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trimEnd();
}

async function main() {
  const baseSha = process.env.MIGRATION_GUARD_BASE_SHA;
  const headSha = process.env.MIGRATION_GUARD_HEAD_SHA;
  if (!/^[0-9a-f]{40}$/i.test(baseSha ?? "")) {
    throw new Error("MIGRATION_GUARD_BASE_SHA must be a full 40-character commit SHA.");
  }
  if (!/^[0-9a-f]{40}$/i.test(headSha ?? "")) {
    throw new Error("MIGRATION_GUARD_HEAD_SHA must be a full 40-character commit SHA.");
  }

  const basePaths = git(["ls-tree", "-r", "--name-only", baseSha, "--", MIGRATIONS_PATH])
    .split("\n")
    .filter((entry) => entry.endsWith(".sql"));
  const baseFilenames = basePaths.map((entry) => path.posix.basename(entry));
  const changes = parseNameStatusZ(
    git(["diff", "--name-status", "-z", "--find-renames", `${baseSha}...${headSha}`, "--", MIGRATIONS_PATH]),
  );
  const headFilenames = (await readdir(MIGRATIONS_PATH)).filter((entry) => entry.endsWith(".sql"));
  const result = assertAppendOnlyMigrationChanges(baseFilenames, changes, headFilenames);

  process.stdout.write(
    [
      "Migration append-only guard passed.",
      `Base migration count: ${result.baseCount}`,
      `Latest base version: ${result.latestBaseVersion}`,
      `New migrations: ${result.added.length}`,
      ...(result.added.length ? result.added.map((name) => `  + ${name}`) : ["  (none)"]),
      "Existing migration files: unchanged.",
    ].join("\n") + "\n",
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`Migration append-only validation failed: ${error.message}\n`);
    process.exitCode = 1;
  });
}
