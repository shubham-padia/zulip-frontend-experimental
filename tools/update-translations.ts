/// <reference types="node" />

// Copies the translations this client uses from a zulip/zulip
// checkout's locale/*/translations.json into locale/, and reports how
// many of the client's messages each language translates.
//
// Zulip's frontend catalogs are keyed by the English message, and so
// is $t (see src/i18n.ts), so a message translates wherever its
// defaultMessage is exactly one of Zulip's English strings. Only
// those entries are kept, so that each language's file stays small.
//
// Usage: node tools/update-translations.ts [zulip-checkout]
// The checkout defaults to ../zulip-server, next to this repository,
// as for tools/dev-server.

import {mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from "node:fs";
import path from "node:path";

import ts from "typescript";
import {z} from "zod/mini";

const repo_dir = path.resolve(import.meta.dirname, "..");
const server_dir = path.resolve(process.argv[2] ?? path.join(repo_dir, "..", "zulip-server"));
const output_dir = path.join(repo_dir, "locale");

const catalog_schema = z.record(z.string(), z.string());

function source_files(directory: string): string[] {
    return readdirSync(directory, {recursive: true, encoding: "utf8"})
        .filter((file) => /\.tsx?$/.test(file))
        .map((file) => path.join(directory, file))
        .toSorted();
}

// Every literal defaultMessage in the client's source, as the
// formatjs extractor finds them.
function client_messages(): Set<string> {
    const messages = new Set<string>();
    for (const file of source_files(path.join(repo_dir, "src"))) {
        const source = ts.createSourceFile(
            file,
            readFileSync(file, "utf8"),
            ts.ScriptTarget.Latest,
            false,
            file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
        );
        const visit = (node: ts.Node): void => {
            if (
                ts.isPropertyAssignment(node) &&
                ts.isIdentifier(node.name) &&
                node.name.text === "defaultMessage" &&
                ts.isStringLiteralLike(node.initializer)
            ) {
                messages.add(node.initializer.text);
            }
            ts.forEachChild(node, visit);
        };
        visit(source);
    }
    return messages;
}

const messages = client_messages();
const locale_root = path.join(server_dir, "locale");
const locales = readdirSync(locale_root, {withFileTypes: true})
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .toSorted();

rmSync(output_dir, {recursive: true, force: true});
const zulip_messages = new Set<string>();
const rows: string[] = [];
for (const locale of locales) {
    const catalog = catalog_schema.parse(
        JSON.parse(readFileSync(path.join(locale_root, locale, "translations.json"), "utf8")),
    );
    for (const key of Object.keys(catalog)) {
        zulip_messages.add(key);
    }
    // An empty string is a message no one has translated yet.
    const kept = Object.fromEntries(
        [...messages]
            .toSorted()
            .flatMap((message) => {
                const translation = catalog[message];
                return translation === undefined || translation === ""
                    ? []
                    : [[message, translation]];
            }),
    );
    const count = Object.keys(kept).length;
    if (count === 0) {
        continue;
    }
    mkdirSync(path.join(output_dir, locale), {recursive: true});
    writeFileSync(
        path.join(output_dir, locale, "translations.json"),
        `${JSON.stringify(kept, null, 4)}\n`,
    );
    rows.push(`${locale.padEnd(8)} ${String(count).padStart(5)}  ${percent(count)}`);
}

function percent(count: number): string {
    return `${((100 * count) / messages.size).toFixed(1)}%`;
}

const shared = [...messages].filter((message) => zulip_messages.has(message)).length;
process.stdout.write(
    [
        `${messages.size} client messages; ${shared} (${percent(shared)}) are Zulip strings.`,
        "",
        "Translated client messages by locale:",
        ...rows,
        "",
    ].join("\n"),
);
