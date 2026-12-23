// Runs the unit tests and checks that they cover every line of each
// module, except the ones listed as exempt, as zulip/zulip's
// tools/test-js-with-node --coverage (Apache-2.0).
//
// The report for people is coverage/index.html.

import {spawnSync} from "node:child_process";
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

import * as z from "zod/mini";

import {exempt_files} from "./coverage_exempt_files.ts";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const report = path.join(root, "coverage", "coverage-final.json");

const coverage_schema = z.record(
    z.string(),
    z.object({
        statementMap: z.record(z.string(), z.object({start: z.object({line: z.number()})})),
        s: z.record(z.string(), z.number()),
    }),
);

// The lines of each file that no test runs, by the file's path in the
// repository.
function read_uncovered_lines(): Map<string, number[]> {
    const coverage = z.parse(coverage_schema, JSON.parse(readFileSync(report, "utf8")));
    return new Map(
        Object.entries(coverage).map(([file, {statementMap: statements, s: counts}]) => {
            const covered = new Set<number>();
            const uncovered = new Set<number>();
            for (const [id, {start}] of Object.entries(statements)) {
                (counts[id] === 0 ? uncovered : covered).add(start.line);
            }
            return [
                path.relative(root, file),
                [...uncovered.difference(covered)].toSorted((a, b) => a - b),
            ];
        }),
    );
}

function print(line: string): void {
    process.stdout.write(`${line}\n`);
}

// Returns whether every module has the coverage it needs.
function check_coverage(uncovered_lines: ReadonlyMap<string, number[]>): boolean {
    let is_ok = true;
    for (const [file, lines] of uncovered_lines) {
        if (lines.length > 0 && !exempt_files.has(file)) {
            print(`ERROR: ${file} has lines that no test runs: ${lines.join(", ")}`);
            is_ok = false;
        }
    }
    for (const file of exempt_files) {
        const lines = uncovered_lines.get(file);
        if (lines === undefined || lines.length === 0) {
            const reason = lines === undefined ? "is gone" : "has complete coverage";
            print(`ERROR: ${file} ${reason}. Remove it from tools/coverage_exempt_files.ts.`);
            is_ok = false;
        }
    }
    return is_ok;
}

const {status} = spawnSync(
    "vitest",
    ["run", "--coverage", "--coverage.reporter=json", "--coverage.reporter=html"],
    {cwd: root, stdio: "inherit"},
);
process.exitCode = status === 0 && check_coverage(read_uncovered_lines()) ? 0 : 1;
