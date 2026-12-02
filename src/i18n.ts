// Adapted from zulip/zulip's web/src/i18n.ts (Apache-2.0). For
// documentation on i18n in Zulip, see:
// https://zulip.readthedocs.io/en/latest/translating/internationalization.html

import {DEFAULT_INTL_CONFIG, IntlErrorCode, createIntl, createIntlCache} from "@formatjs/intl";
import type {IntlShape} from "@formatjs/intl";
import {IntlMessageFormat} from "intl-messageformat";
import type {FormatXMLElementFn, PrimitiveType} from "intl-messageformat";
import {createSignal} from "solid-js";
import * as z from "zod/mini";

// Zulip's catalogs, copied by tools/sync-translations. Each is its
// own chunk, so the app fetches only the one it shows.
const catalog_loaders = import.meta.glob<unknown>("../locale/*/translations.json", {
    import: "default",
});

const catalog_schema = z.record(z.string(), z.string());

// A language code, such as "zh-hans", as the name of its directory in
// locale/, such as "zh_Hans", as Django's to_locale.
function to_locale(language: string): string {
    const [base = "", country, ...rest] = language.toLowerCase().split("-");
    if (country === undefined) {
        return base;
    }
    const region =
        country.length > 2 ? country[0]?.toUpperCase() + country.slice(1) : country.toUpperCase();
    return [`${base}_${region}`, ...rest].join("-");
}

function catalog_loader(language: string): (() => Promise<unknown>) | undefined {
    return catalog_loaders[`../locale/${to_locale(language)}/translations.json`];
}

// The languages written right to left, as Django's LANGUAGES_BIDI,
// which the server uses.
const rtl_languages = new Set(["he", "ar", "ar-dz", "ckb", "fa", "ug", "ur"]);

const cache = createIntlCache();

function create_language_intl(language: string, messages: Record<string, string>): IntlShape {
    return createIntl(
        {
            locale: language,
            defaultLocale: "en",
            messages,
            onError(error) {
                // Ignore complaints about strings that Zulip has not
                // translated, or that only this client has.
                if (error.code !== IntlErrorCode.MISSING_TRANSLATION) {
                    DEFAULT_INTL_CONFIG.onError(error);
                }
            },
        },
        cache,
    );
}

// Replaced by set_language; importers see the current one.
export let intl = create_language_intl("en", {});

// The code of the language shown, for the parts of the app that are
// drawn again when it changes.
const [shown_language, set_shown_language] = createSignal("en");
export {shown_language};

// The language to show before the user's own setting is known, as
// the server picks one for a logged-out visitor: the browser's first
// language that Zulip is translated to, or English.
export function browser_language(languages: readonly string[] = navigator.languages): string {
    for (const tag of languages) {
        const code = tag.toLowerCase();
        const base = code.split("-", 1)[0] ?? code;
        for (const candidate of [code, base]) {
            if (candidate === "en" || catalog_loader(candidate) !== undefined) {
                return candidate;
            }
        }
    }
    return "en";
}

let requested_language = "en";

// Shows the language with the code, such as the user's
// default_language setting, once its catalog has loaded. A language
// without a catalog shows the English messages. If the catalog fails
// to load, the current language stays.
export async function set_language(language: string): Promise<void> {
    if (language === requested_language) {
        return;
    }
    requested_language = language;
    const loader = catalog_loader(language);
    let messages: Record<string, string> = {};
    if (loader !== undefined) {
        try {
            // Zulip's catalogs list untranslated messages as "".
            messages = Object.fromEntries(
                Object.entries(catalog_schema.parse(await loader())).filter(
                    ([, translation]) => translation !== "",
                ),
            );
        } catch {
            if (requested_language === language) {
                requested_language = intl.locale;
            }
            return;
        }
    }
    // A later call has asked for another language.
    if (requested_language !== language) {
        return;
    }
    intl = create_language_intl(language, messages);
    document.documentElement.lang = language;
    document.documentElement.dir = rtl_languages.has(language) ? "rtl" : "ltr";
    set_shown_language(language);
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
    return intl.formatMessage(message, values);
}

// A message with tags, such as "<z-link>Learn more</z-link>", as the
// parts the caller renders, the way Zulip's $t_html fills tags with
// HTML. Each tag's function gets the parts inside the tag.
export function $t_parts<T>(
    descriptor: {defaultMessage: string; description?: string},
    values: Record<string, PrimitiveType | FormatXMLElementFn<T>>,
): (string | T)[] {
    const source = intl.messages[descriptor.defaultMessage] ?? descriptor.defaultMessage;
    const parts = new IntlMessageFormat(source, intl.locale).format<T>(values);
    return Array.isArray(parts) ? parts : [parts];
}
