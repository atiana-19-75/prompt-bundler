#!/usr/bin/env node
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { BundleError, bundleFile } from "./bundle.ts";

const USAGE = [
  "usage: pbundle <entry> [options]",
  "",
  "  --partials <dir>   directory holding partial templates (default: partials)",
  "  --extension <ext>  suffix for partial files (default: .md)",
  "  --out <file>       write the bundle to a file instead of stdout",
  "  --check            resolve includes and report, write nothing",
  "  --json             print a JSON report instead of template text",
  "  -h, --help         show this message",
].join("\n");

export interface CliResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

function execute(argv: string[]): CliResult {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      partials: { type: "string", default: "partials" },
      extension: { type: "string", default: ".md" },
      out: { type: "string" },
      check: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values.help) {
    return { exitCode: 0, stdout: `${USAGE}\n`, stderr: "" };
  }
  if (positionals.length !== 1) {
    return { exitCode: 1, stdout: "", stderr: `expected exactly one entry template\n\n${USAGE}\n` };
  }

  const result = bundleFile(positionals[0], {
    partialsDir: values.partials ?? "partials",
    extension: values.extension ?? ".md",
  });
  const bytes = Buffer.byteLength(result.text, "utf8");
  const count = result.dependencies.length;

  if (values.check) {
    return { exitCode: 0, stdout: `ok ${count} partials, ${bytes} bytes\n`, stderr: "" };
  }
  if (values.json) {
    const payload = { entry: result.entry, bytes, dependencies: result.dependencies };
    return { exitCode: 0, stdout: `${JSON.stringify(payload, null, 2)}\n`, stderr: "" };
  }
  if (values.out) {
    const target = resolve(values.out);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, result.text, "utf8");
    return { exitCode: 0, stdout: `wrote ${target} (${bytes} bytes, ${count} partials)\n`, stderr: "" };
  }
  const text = result.text.endsWith("\n") ? result.text : `${result.text}\n`;
  return { exitCode: 0, stdout: text, stderr: "" };
}

export function run(argv: string[]): CliResult {
  try {
    return execute(argv);
  } catch (error) {
    if (error instanceof BundleError) {
      return { exitCode: 2, stdout: "", stderr: `${error.code}: ${error.message}\n` };
    }
    return { exitCode: 1, stdout: "", stderr: `${(error as Error).message}\n` };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const outcome = run(process.argv.slice(2));
  if (outcome.stdout) process.stdout.write(outcome.stdout);
  if (outcome.stderr) process.stderr.write(outcome.stderr);
  process.exitCode = outcome.exitCode;
}
