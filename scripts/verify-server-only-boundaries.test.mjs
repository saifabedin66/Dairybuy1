import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const packageJson = JSON.parse(read("../package.json"));
const packageLock = JSON.parse(read("../package-lock.json"));

test("service-role client module is explicitly server-only", () => {
  const source = read("../src/lib/supabase/admin.ts");
  assert.match(source, /^import ["']server-only["'];/m);
});

test("service-role storefront data module is explicitly server-only", () => {
  const source = read("../src/lib/services/storefront-server.ts");
  assert.match(source, /^import ["']server-only["'];/m);
});

test("server-only marker is a locked production dependency", () => {
  assert.equal(packageJson.dependencies?.["server-only"], "0.0.1");
  assert.equal(packageLock.packages?.[""].dependencies?.["server-only"], "0.0.1");
  assert.equal(packageLock.packages?.["node_modules/server-only"]?.version, "0.0.1");
});

test("service-role credential is read only from a non-public server environment variable", () => {
  const source = read("../src/lib/supabase/admin.ts");
  assert.match(source, /process\.env\["SUPABASE_SERVICE_ROLE_KEY"\]/);
  assert.doesNotMatch(source, /NEXT_PUBLIC_[A-Z0-9_]*SERVICE_ROLE/i);
  assert.doesNotMatch(source, /export\s+(?:const|let|var)\s+\w*(?:KEY|SECRET|TOKEN)/i);
});
