# prompt-bundler

Bundle prompt templates with their partials into one resolved file. `pbundle` expands `@include` markers line by line, keeps indentation intact, and fails loudly on missing partials or include cycles.

```sh
node --experimental-strip-types src/cli.ts prompts/cron-review.md --partials partials --out dist/cron-review.txt
```

```
wrote /srv/prompts/dist/cron-review.txt (1284 bytes, 3 partials)
```

The template it started from:

```md
You review cron job health reports.

@include role
@include rules/scheduling

Report every failure in the attached run log.
```

## How it works

Each line of the entry template is scanned for an include marker. A matching partial is read from the partials directory, expanded recursively, and re-indented to the column of the marker. Everything else is copied through untouched, so the output is plain text you can pipe into any model client.

## Include syntax

| Marker | Meaning |
| --- | --- |
| `@include role` | inline `partials/role.md`, indented to the marker |
| `@include rules/scheduling` | nested path below the partials directory |
| `@include role.md` | explicit extension is accepted |
| `@@include role` | doubled marker, kept as literal text |

Markers must sit on a line of their own. A name that leaves the partials directory is rejected.

## Options

| Flag | Default | Purpose |
| --- | --- | --- |
| `--partials <dir>` | `partials` | directory searched for partial files |
| `--extension <ext>` | `.md` | suffix appended when a marker omits it |
| `--out <file>` | stdout | write the bundle to disk, creating parent directories |
| `--check` | off | resolve everything and report, write nothing |
| `--json` | off | print a JSON report instead of template text |

Exit codes: `0` bundled, `1` bad usage, `2` missing partial, cycle, depth limit, or path escape.

## JSON report

```sh
node --experimental-strip-types src/cli.ts prompts/cron-review.md --json
```

```json
{
  "entry": "/srv/prompts/prompts/cron-review.md",
  "bytes": 1284,
  "dependencies": ["role.md", "rules/scheduling.md", "rules/severity.md"]
}
```

## Project layout

```
src/bundle.ts   resolver with cycle, depth, and escape checks
src/cli.ts      flag parsing and report output
tests/          node:test suites for the resolver and the cli
```

## Development

```sh
node --experimental-strip-types --test tests/
```

No packages are installed: only Node 22.6 or newer built-ins are used, and type stripping removes the need for a build step.

## Limitations

Partials are read from disk on every run, there is no watch mode, and includes take no arguments. Front matter passes through as ordinary text.

MIT licensed. Source: https://github.com/atiana-19-75/prompt-bundler
