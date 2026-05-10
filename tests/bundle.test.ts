import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { BundleError, bundleFile } from "../src/bundle.ts";
import { run } from "../src/cli.ts";

const roots: string[] = [];

function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "pbundle-"));
  roots.push(root);
  for (const [name, body] of Object.entries(files)) {
    const full = join(root, name);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, body, "utf8");
  }
  return root;
}

function options(root: string) {
  return { partialsDir: join(root, "partials"), extension: ".md" };
}

after(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("bundleFile", () => {
  it("expands nested partials and keeps indentation", () => {
    const root = fixture({
      "main.md": "Review this job.\n\n  @include rules\n",
      "partials/rules.md": "Check the schedule.\n@include severity",
      "partials/severity.md": "Escalate on failures.",
    });
    const result = bundleFile(join(root, "main.md"), options(root));
    assert.equal(result.text, "Review this job.\n\n  Check the schedule.\n  Escalate on failures.\n");
  });

  it("lists each dependency once, sorted", () => {
    const root = fixture({
      "main.md": "@include beta\n@include alpha\n",
      "partials/alpha.md": "A",
      "partials/beta.md": "B\n@include alpha",
    });
    const result = bundleFile(join(root, "main.md"), options(root));
    assert.deepEqual(result.dependencies, ["alpha.md", "beta.md"]);
  });

  it("rejects include cycles", () => {
    const root = fixture({
      "main.md": "@include a",
      "partials/a.md": "@include b",
      "partials/b.md": "@include a",
    });
    assert.throws(
      () => bundleFile(join(root, "main.md"), options(root)),
      (error: unknown) => error instanceof BundleError && error.code === "cycle",
    );
  });

  it("rejects missing partials", () => {
    const root = fixture({ "main.md": "@include ghost" });
    assert.throws(
      () => bundleFile(join(root, "main.md"), options(root)),
      (error: unknown) => error instanceof BundleError && error.code === "missing",
    );
  });

  it("keeps doubled markers as literal text", () => {
    const root = fixture({ "main.md": "@@include role" });
    const result = bundleFile(join(root, "main.md"), options(root));
    assert.equal(result.text, "@include role");
  });
});

describe("cli", () => {
  it("summarises a check run", () => {
    const root = fixture({ "main.md": "@include role", "partials/role.md": "You review cron jobs." });
    const outcome = run([join(root, "main.md"), "--partials", join(root, "partials"), "--check"]);
    assert.equal(outcome.exitCode, 0);
    assert.match(outcome.stdout, /^ok 1 partials, \d+ bytes\n$/);
  });

  it("writes the bundle to disk", () => {
    const root = fixture({ "main.md": "@include role", "partials/role.md": "You review cron jobs." });
    const target = join(root, "dist", "bundle.txt");
    const outcome = run([join(root, "main.md"), "--partials", join(root, "partials"), "--out", target]);
    assert.equal(outcome.exitCode, 0);
    assert.match(outcome.stdout, /^wrote /);
    assert.equal(readFileSync(target, "utf8"), "You review cron jobs.");
  });

  it("prints a json report", () => {
    const root = fixture({ "main.md": "@include role", "partials/role.md": "You review cron jobs." });
    const outcome = run([join(root, "main.md"), "--partials", join(root, "partials"), "--json"]);
    const report = JSON.parse(outcome.stdout) as { bytes: number; dependencies: string[] };
    assert.equal(outcome.exitCode, 0);
    assert.deepEqual(report.dependencies, ["role.md"]);
    assert.ok(report.bytes > 0);
  });

  it("exits with 2 when the entry is missing", () => {
    const root = fixture({ "partials/role.md": "You review cron jobs." });
    const outcome = run([join(root, "missing.md"), "--partials", join(root, "partials")]);
    assert.equal(outcome.exitCode, 2);
    assert.match(outcome.stderr, /^entry: /);
  });

  it("exits with 1 on bad usage", () => {
    const outcome = run([]);
    assert.equal(outcome.exitCode, 1);
    assert.match(outcome.stderr, /expected exactly one entry template/);
  });
});
