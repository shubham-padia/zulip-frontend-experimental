/// <reference types="node" />

// Copies the translations this client uses from a zulip/zulip
// checkout's locale/*/translations.json into locale/, and reports how
// many of the client's messages each language translates.
//
// Zulip's frontend catalogs are keyed by the English message, and so
// is $t (see src/i18n.ts), so a message translates wherever its
// defaultMessage is exactly one of Zulip's English strings. Where the
// two differ only in form, such as the name of a tag, the translation
// is adapted; see equivalent_message.ts. The texts of the sign-in
// pages come from the server's locale/*/LC_MESSAGES/django.po. Only those entries are kept,
// so that each language's file stays small.
//
// Usage: node tools/update-translations.ts [zulip-checkout]
// The checkout defaults to ../zulip-server, next to this repository,
// as for tools/dev-server.

import {existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from "node:fs";
import path from "node:path";

import ts from "typescript";
import {z} from "zod/mini";

import type {Catalog} from "./equivalent_message.ts";
import {create_translator_finder, first_translation} from "./equivalent_message.ts";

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

function has_only_closed_tags(message: string): boolean {
    return !message.replaceAll(/<(\w+)>([^<>]*)<\/\1>/g, "$2").includes("<");
}

// The server's own catalog, which has the texts of its sign-in pages,
// as messages like the client's: tags lose their attributes, which
// are the code's. Skips those that can't be: with a tag that is not
// closed, such as <br>, and with plurals.
function server_catalog(locale: string): Catalog {
    const file = path.join(locale_root, locale, "LC_MESSAGES", "django.po");
    if (!existsSync(file)) {
        return {};
    }
    const catalog: Catalog = {};
    for (const entry of readFileSync(file, "utf8").split("\n\n")) {
        const match = /^msgid ((?:".*"\n)+)msgstr ((?:".*"\n?)+)$/m.exec(entry);
        if (match === null || /^#,.*\bfuzzy\b/m.test(entry)) {
            continue;
        }
        const [message, translation] = [match[1] ?? "", match[2] ?? ""].map((lines) =>
            lines
                .trim()
                .split("\n")
                .map((line) => z.string().parse(JSON.parse(line)))
                .join("")
                .replaceAll(/%\((\w+)\)s/g, "{$1}")
                .replaceAll(/<(\w+)\s[^<>]*>/g, "<$1>")
                // Quotes that ICU MessageFormat would take for its own.
                .replaceAll(/'(\{\w+\})'/g, "''$1''"),
        );
        if (
            message !== undefined &&
            translation !== undefined &&
            message !== "" &&
            has_only_closed_tags(message) &&
            has_only_closed_tags(translation) &&
            !/%|\{(?!\w+\})/.test(message + translation)
        ) {
            catalog[message] = translation;
        }
    }
    return catalog;
}

// The web app's catalog, with some of its messages in a form the
// client can use: without HTML entities, a paragraph around the text,
// and quotes that ICU MessageFormat takes for its own, and each line
// of a message as one of its own.
function web_catalog(locale: string): Catalog {
    const file = path.join(locale_root, locale, "translations.json");
    const catalog = catalog_schema.parse(JSON.parse(readFileSync(file, "utf8")));
    const clean = (text: string): string =>
        text
            .replaceAll("&#8209;", "\u{2011}")
            .replaceAll("''''", '"')
            .replaceAll(/%'(\{\w+\})'/g, "$1")
            .replaceAll(/^<p>|<\/p>$/g, "")
            // A slip in Zulip's English text.
            .replace("will lose access content in", "will lose access to content in");
    const cleaned: Catalog = {};
    for (const [message, translation] of Object.entries(catalog)) {
        if (translation === "") {
            continue;
        }
        cleaned[message] = translation;
        cleaned[clean(message)] = clean(translation);
        const lines = message.split(/ ?<br ?\/> ?/);
        const translated_lines = translation.split(/ ?<br ?\/> ?/);
        if (lines.length > 1 && lines.length === translated_lines.length) {
            for (const [index, line] of lines.entries()) {
                cleaned[line] = translated_lines[index] ?? "";
            }
        }
    }
    return cleaned;
}

const zulip_messages = new Set<string>();
const catalogs = new Map(
    locales.map((locale) => {
        const catalog = {...server_catalog(locale), ...web_catalog(locale)};
        for (const message of Object.keys(catalog)) {
            zulip_messages.add(message);
        }
        return [locale, catalog];
    }),
);
const find_translators = create_translator_finder(zulip_messages);
const translators = new Map(
    [...messages].toSorted().map((message) => [message, find_translators(message)]),
);

rmSync(output_dir, {recursive: true, force: true});
const rows: string[] = [];
for (const [locale, catalog] of catalogs) {
    const kept: Catalog = {};
    for (const [message, found] of translators) {
        const translation = first_translation(found, catalog);
        if (translation !== undefined) {
            kept[message] = translation;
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

const shared = translators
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
if (process.argv.includes("--list")) {
    for (const [message, found] of translators) {
        if (found.length === 0) {
            process.stdout.write(`${message}\n`);
        }
    }
}
