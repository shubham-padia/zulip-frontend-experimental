// Adapted from zulip/zulip's web/src/i18n.ts (Apache-2.0). For
// documentation on i18n in Zulip, see:
// https://zulip.readthedocs.io/en/latest/translating/internationalization.html

import {DEFAULT_INTL_CONFIG, IntlErrorCode, createIntl, createIntlCache} from "@formatjs/intl";
import {IntlMessageFormat} from "intl-messageformat";
import type {FormatXMLElementFn, PrimitiveType} from "intl-messageformat";

const cache = createIntlCache();
export const intl = createIntl(
    {
        locale: navigator.language,
        defaultLocale: "en",
        // Translations are not bundled yet, so every locale falls
        // back to the English default messages.
        messages: {},
        onError(error) {
            if (error.code !== IntlErrorCode.MISSING_TRANSLATION) {
                DEFAULT_INTL_CONFIG.onError(error);
            }
        },
    },
    cache,
);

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
