import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, it } from "node:test";
import { BundleError, bundleFile } from "../src/bundle.ts";

const roots: string[] = [];

function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "pbundle-guard-"));
  roots.push(root);
  for (const [name, body] of Object.entries(files)) {
    const full = join(root, name);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, body, "utf8");
  }
  return root;
}

after(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

it("blocks partials outside the partials directory", () => {
  const root = fixture({ "main.md": "@include ../secrets" });
  assert.throws(
    () => bundleFile(join(root, "main.md"), { partialsDir: join(root, "partials"), extension: ".md" }),
    (error: unknown) => error instanceof BundleError && error.code === "escape",
  );
});

it("stops recursion at the depth limit", () => {
  const files: Record<string, string> = { "main.md": "@include p0" };
  for (let index = 0; index < 3; index += 1) {
    files[`partials/p${index}.md`] = `@include p${index + 1}`;
  }
  files["partials/p3.md"] = "leaf";
  const root = fixture(files);
  assert.throws(
    () => bundleFile(join(root, "main.md"), { partialsDir: join(root, "partials"), extension: ".md", maxDepth: 2 }),
    (error: unknown) => error instanceof BundleError && error.code === "depth",
  );
});
