import { existsSync, readFileSync } from "node:fs";
import { relative, resolve } from "node:path";

export const INCLUDE_PATTERN = /^([ \t]*)@include\s+([A-Za-z0-9._/-]+)\s*$/;
export const ESCAPED_PATTERN = /^([ \t]*)@@include\s+(.+)$/;
export const MAX_DEPTH = 16;

export interface BundleOptions {
  partialsDir: string;
  extension: string;
  maxDepth?: number;
}

export interface BundleResult {
  entry: string;
  text: string;
  dependencies: string[];
}

export class BundleError extends Error {
  code: string;
  path: string;

  constructor(code: string, message: string, path: string) {
    super(message);
    this.name = "BundleError";
    this.code = code;
    this.path = path;
  }
}

interface ResolveState {
  stack: string[];
  dependencies: string[];
}

function partialFile(name: string, options: BundleOptions): string {
  const root = resolve(options.partialsDir);
  const fileName = name.endsWith(options.extension) ? name : `${name}${options.extension}`;
  const full = resolve(root, fileName);
  const inside = relative(root, full);
  if (inside.length === 0 || inside.startsWith("..")) {
    throw new BundleError("escape", `partial resolves outside ${root}: ${name}`, full);
  }
  return full;
}

function expand(text: string, source: string, options: BundleOptions, state: ResolveState, depth: number): string {
  const limit = options.maxDepth ?? MAX_DEPTH;
  if (depth > limit) {
    throw new BundleError("depth", `include nesting above ${limit} in ${source}`, source);
  }
  const output: string[] = [];
  for (const line of text.replace(/\r\n/g, "\n").split("\n")) {
    const escaped = ESCAPED_PATTERN.exec(line);
    if (escaped) {
      output.push(`${escaped[1]}@include ${escaped[2]}`);
      continue;
    }
    const match = INCLUDE_PATTERN.exec(line);
    if (!match) {
      output.push(line);
      continue;
    }
    const indent = match[1];
    const file = partialFile(match[2], options);
    if (state.stack.includes(file)) {
      const chain = [...state.stack, file].join(" -> ");
      throw new BundleError("cycle", `include cycle: ${chain}`, file);
    }
    if (!existsSync(file)) {
      throw new BundleError("missing", `partial not found: ${match[2]}`, file);
    }
    state.dependencies.push(file);
    const body = readFileSync(file, "utf8").replace(/\n+$/, "");
    const nested = expand(body, file, options, { stack: [...state.stack, file], dependencies: state.dependencies }, depth + 1);
    for (const nestedLine of nested.split("\n")) {
      output.push(nestedLine.length > 0 ? indent + nestedLine : nestedLine);
    }
  }
  return output.join("\n");
}

export function bundleFile(entry: string, options: BundleOptions): BundleResult {
  const source = resolve(entry);
  if (!existsSync(source)) {
    throw new BundleError("entry", `entry template not found: ${entry}`, source);
  }
  const state: ResolveState = { stack: [source], dependencies: [] };
  const text = expand(readFileSync(source, "utf8"), source, options, state, 0);
  const root = resolve(options.partialsDir);
  const dependencies = [...new Set(state.dependencies)].map((file) => relative(root, file)).sort();
  return { entry: source, text, dependencies };
}
