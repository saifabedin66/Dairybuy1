#!/usr/bin/env node

import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const VERSION_PATTERN = /^([0-9]{14})_.+\.sql$/;

export function parseMigrationFilenames(filenames) {
  const sqlFiles = filenames.filter((name) => name.endsWith(".sql"));
  if (sqlFiles.length === 0) throw new Error("No SQL migration files were found.");

  const migrations = sqlFiles.map((filename) => {
    const match = VERSION_PATTERN.exec(filename);
    if (!match) throw new Error(`Invalid migration filename: ${filename}`);
    return { version: match[1], filename };
  });

  const seen = new Set();
  for (const migration of migrations) {
    if (seen.has(migration.version)) {
      throw new Error(`Duplicate migration version: ${migration.version}`);
    }
    seen.add(migration.version);
  }

  migrations.sort((a, b) => a.version.localeCompare(b.version));
  return migrations;
}

export function parseVersionManifest(contents, label = "remote migration ledger") {
  const versions = contents.split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
  const seen = new Set();
  for (const version of versions) {
    if (!/^[0-9]{14}$/.test(version)) {
      throw new Error(`Invalid version in ${label}: ${version}`);
    }
    if (seen.has(version)) throw new Error(`Duplicate version in ${label}: ${version}`);
    seen.add(version);
  }
  return versions;
}

export function compareMigrationPrefix(localVersions, remoteVersions) {
  if (localVersions.length === 0) throw new Error("Local migration manifest is empty.");
  if (remoteVersions.length > localVersions.length) {
    throw new Error("Remote migration history is ahead of the reviewed local migration chain.");
  }
  for (let index = 0; index < remoteVersions.length; index += 1) {
    if (remoteVersions[index] !== localVersions[index]) {
      throw new Error(
        `Migration history diverges at position ${index + 1}: local=${localVersions[index]}, remote=${remoteVersions[index]}. Refusing to continue.`,
      );
    }
  }
  return localVersions.slice(remoteVersions.length);
}

export function assertExactMigrationParity(localVersions, remoteVersions) {
  const pending = compareMigrationPrefix(localVersions, remoteVersions);
  if (pending.length > 0) {
    throw new Error(`Remote migration history is behind by ${pending.length} migration(s): ${pending.join(",")}`);
  }
  return true;
}

function argumentValue(args, name) {
  const index = args.indexOf(name);
  return index < 0 ? null : args[index + 1] ?? null;
}

async function main() {
  const args = process.argv.slice(2);
  const migrationsDir = path.resolve(argumentValue(args, "--migrations-dir") ?? "supabase/migrations");
  const remoteFile = argumentValue(args, "--remote-file");
  const manifestOutput = argumentValue(args, "--manifest-output");
  const requireExact = args.includes("--require-exact");

  const entries = await readdir(migrationsDir);
  const migrations = parseMigrationFilenames(entries);
  const localVersions = migrations.map(({ version }) => version);

  if (manifestOutput) {
    await writeFile(path.resolve(manifestOutput), `${localVersions.join("\n")}\n`, "utf8");
  }

  if (!remoteFile) {
    process.stdout.write(`Validated ${localVersions.length} unique, ordered SQL migrations. Latest: ${localVersions.at(-1)}\n`);
    return;
  }

  const remoteContents = await readFile(path.resolve(remoteFile), "utf8");
  const remoteVersions = parseVersionManifest(remoteContents);
  const pending = compareMigrationPrefix(localVersions, remoteVersions);
  if (requireExact) assertExactMigrationParity(localVersions, remoteVersions);

  process.stdout.write(
    [
      `Local migrations: ${localVersions.length}`,
      `Remote applied prefix: ${remoteVersions.length}`,
      `Pending migrations: ${pending.length}`,
      `Latest local migration: ${localVersions.at(-1)}`,
      pending.length ? `Pending versions: ${pending.join(",")}` : "Migration histories are exactly in sync.",
    ].join("\n") + "\n",
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`Migration manifest validation failed: ${error.message}\n`);
    process.exitCode = 1;
  });
}
