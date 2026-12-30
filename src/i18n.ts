// Adapted from zulip/zulip's web/src/i18n.ts (Apache-2.0). For
// documentation on i18n in Zulip, see:
// https://zulip.readthedocs.io/en/latest/translating/internationalization.html

import {DEFAULT_INTL_CONFIG, IntlErrorCode, createIntl, createIntlCache} from "@formatjs/intl";
import type {IntlShape} from "@formatjs/intl";
import {IntlMessageFormat} from "intl-messageformat";
import type {FormatXMLElementFn, PrimitiveType} from "intl-messageformat";
import {createSignal, getObserver} from "solid-js";
import {z} from "zod/mini";

// Each language's catalog, from tools/update-translations, as its own
// chunk, so that only the user's language is downloaded.
const catalog_loaders = import.meta.glob("../locale/*/translations.json", {import: "default"});
const catalog_schema = z.record(z.string(), z.string());

// Zulip's locale directory names, such as "zh_Hans", by the language
// code Zulip's settings use, such as "zh-hans".
const catalog_locales = new Map(
    Object.keys(catalog_loaders).flatMap((file) => {
        const locale = /\/locale\/([^/]+)\/translations\.json$/.exec(file)?.[1];
        return locale === undefined ? [] : [[locale.replace("_", "-").toLowerCase(), locale]];
    }),
);

// The languages written right to left: Django's LANGUAGES_BIDI, which
// Zulip's server uses, and Bakhtiari, which Zulip offers and writes
// in the Persian alphabet.
const RTL_LANGUAGES = new Set(["ar", "bqi", "ckb", "fa", "he", "ug", "ur"]);

export function is_rtl_language(language: string): boolean {
    return RTL_LANGUAGES.has(language.toLowerCase().split("-", 1)[0] ?? "");
}

// The BCP 47 tag for a Zulip language code, such as "zh-Hans" for
// "zh-hans", as Django's to_locale names its locale directory.
export function language_tag(language: string): string {
    const [primary = "", region, ...rest] = language.toLowerCase().split("-");
    if (region === undefined) {
        return primary;
    }
    const subtag =
        region.length > 2 ? region[0]!.toUpperCase() + region.slice(1) : region.toUpperCase();
    return [primary, subtag, ...rest].join("-");
}

// The language with a catalog that best fits the browser's preferred
// languages, as the server picks one for a logged-out page, or "en".
export function browser_language(preferred: readonly string[]): string {
    for (const tag of preferred) {
        const code = tag.toLowerCase();
        const primary = code.split("-", 1)[0] ?? "";
        if (code === "en" || primary === "en") {
            return catalog_locales.has(code) ? code : "en";
        }
        if (catalog_locales.has(code)) {
            return code;
        }
        if (catalog_locales.has(primary)) {
            return primary;
        }
    }
    return "en";
}

const cache = createIntlCache();

function make_intl(locale: string, messages: Record<string, string>): IntlShape {
    return createIntl(
        {
            locale,
            defaultLocale: "en",
            messages,
            onError(error) {
                // A message missing from the catalog falls back to
                // English, and a language the browser has no locale
                // data for formats as English.
                if (
                    error.code !== IntlErrorCode.MISSING_TRANSLATION &&
                    error.code !== IntlErrorCode.MISSING_DATA
                ) {
                    DEFAULT_INTL_CONFIG.onError(error);
                }
            },
        },
        cache,
    );
}

let current = make_intl("en", {});
const [current_signal, set_current_signal] = createSignal(current);

// Reading the signal only where something tracks it updates the UI
// when the language changes, without the strict-read warning a read
// in an event handler or a component's body gives.
function active_intl(): IntlShape {
    return getObserver() === null ? current : current_signal();
}

// Always the current language's formatters, so that callers can keep
// the import.
export const intl: IntlShape = new Proxy(current, {
    get(_target, key) {
        const value: unknown = Reflect.get(active_intl(), key);
        return value;
    },
});

let latest_request = 0;
let applied_language = "en";

// Switches the UI to a Zulip language code, such as a user's
// default_language, once its catalog has loaded. The newest call
// wins, should an older catalog load later.
export async function set_language(language: string): Promise<void> {
    latest_request += 1;
    const request = latest_request;
    const code = language.toLowerCase();
    if (code === applied_language) {
        return;
    }
    const locale = catalog_locales.get(code);
    const loader =
        locale === undefined ? undefined : catalog_loaders[`../locale/${locale}/translations.json`];
    let messages: Record<string, string> = {};
    if (loader !== undefined) {
        try {
            messages = catalog_schema.parse(await loader());
        } catch {
            // Should the catalog fail to load, as when the server was
            // updated since the page loaded, the UI stays in English.
        }
    }
    if (request !== latest_request) {
        return;
    }
    applied_language = code;
    const tag = language_tag(code);
    current = make_intl(tag, messages);
    set_current_signal(current);
    document.documentElement.lang = tag;
    document.documentElement.dir = is_rtl_language(code) ? "rtl" : "ltr";
}

// Zulip's translation catalogs are keyed by the English message
// itself; its build sets each message's id to its default message
// (idInterpolationPattern "[content]"). We do the same at runtime,
// so Zulip's catalogs can be reused unchanged.
export function $t(
    descriptor: {defaultMessage: string; description?: string},
    values?: Record<string, PrimitiveType | FormatXMLElementFn<string, string>>,
): string {
    const message = {...descriptor, id: descriptor.defaultMessage};
    return active_intl().formatMessage(message, values);
}

function is_english(locale: string): boolean {
    return locale.split("-", 1)[0] === "en";
}

// A short name for where there is little room. Zulip has no
// translations of these, so other languages show the longer name that
// Zulip has translated, if they have it.
export function $t_short(
    short: {defaultMessage: string},
    longer: {defaultMessage: string},
): string {
    const {locale, messages} = active_intl();
    return !is_english(locale) && Object.hasOwn(messages, longer.defaultMessage)
        ? $t(longer)
        : $t(short);
}

// Whether a message shows in the user's language, for a new text that
// can fall back to one of Zulip's.
export function is_translated(message: string): boolean {
    const {locale, messages} = active_intl();
    return is_english(locale) || Object.hasOwn(messages, message);
}

// A message with tags, such as "<z-link>Learn more</z-link>", as the
// parts the caller renders, the way Zulip's $t_html fills tags with
// HTML. Each tag's function gets the parts inside the tag. A value
// may be a part too, such as names with icons.
export function $t_parts<T>(
    descriptor: {defaultMessage: string; description?: string},
    values: Record<string, PrimitiveType | T | FormatXMLElementFn<T>>,
): (string | T)[] {
    const current_intl = active_intl();
    const source = current_intl.messages[descriptor.defaultMessage] ?? descriptor.defaultMessage;
    const parts = new IntlMessageFormat(source, current_intl.locale).format<T>(values);
    return Array.isArray(parts) ? parts : [parts];
}
