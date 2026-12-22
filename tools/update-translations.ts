/// <reference types="node" />

// Copies the translations this client uses from a zulip/zulip
// checkout's locale/*/translations.json into locale/, and reports how
// many of the client's messages each language translates.
//
// Zulip's frontend catalogs are keyed by the English message, and so
// is $t (see src/i18n.ts), so a message translates wherever its
// defaultMessage is exactly one of Zulip's English strings. Where the
// two differ only in form, such as the name of a tag, the translation
// is adapted; see equivalent_message.ts. Only those entries are kept,
// so that each language's file stays small.
//
// Usage: node tools/update-translations.ts [zulip-checkout]
// The checkout defaults to ../zulip-server, next to this repository,
// as for tools/dev-server.

import {mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from "node:fs";
import path from "node:path";

import ts from "typescript";
import {z} from "zod/mini";

import {equivalence_key, translation_adapter} from "./equivalent_message.ts";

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
    const files = source_files(path.join(repo_dir, "src"));
    for (const file of files) {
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

const catalogs = new Map(
    locales.map((locale) => [
        locale,
        catalog_schema.parse(
            JSON.parse(readFileSync(path.join(locale_root, locale, "translations.json"), "utf8")),
        ),
    ]),
);
const zulip_messages = new Set(catalogs.values().flatMap((catalog) => Object.keys(catalog)));
const zulip_messages_by_key = Map.groupBy(zulip_messages, equivalence_key);

type Source = {zulip_message: string; adapt: (translation: string) => string | undefined};

// Where a client message's translations come from: its own entry
// first, then those of equivalent messages.
function translation_sources(message: string): Source[] {
    const equivalents = (zulip_messages_by_key.get(equivalence_key(message)) ?? [])
        .filter((zulip_message) => zulip_message !== message)
        .map((zulip_message) => ({
            zulip_message,
            adapt: translation_adapter(message, zulip_message),
        }))
        .filter((source): source is Source => source.adapt !== undefined);
    return zulip_messages.has(message)
        ? [{zulip_message: message, adapt: (translation) => translation}, ...equivalents]
        : equivalents;
}

const sources = new Map(
    [...messages].toSorted().map((message) => [message, translation_sources(message)]),
);

rmSync(output_dir, {recursive: true, force: true});
const rows: string[] = [];
for (const [locale, catalog] of catalogs) {
    const kept: Record<string, string> = {};
    for (const [message, message_sources] of sources) {
        for (const {zulip_message, adapt} of message_sources) {
            // An empty string is a message no one has translated yet.
            const translation = adapt(catalog[zulip_message] ?? "") ?? "";
            if (translation !== "") {
                kept[message] = translation;
                break;
            }
        }
    }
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

const shared = sources
    .values()
    .filter((found) => found.length > 0)
    .toArray().length;
process.stdout.write(
    [
        `${messages.size} client messages; ${shared} (${percent(shared)}) are Zulip strings.`,
        "",
        "Translated client messages by locale:",
        ...rows,
        "",
    ].join("\n"),
);
