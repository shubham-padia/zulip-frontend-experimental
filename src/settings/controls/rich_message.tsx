// A translated message with markup, such as "When you deactivate
// <b>{name}</b>, ...", as zulip/zulip's $t_html with its {{#tr}}
// tags (Apache-2.0). Tags become elements, so no HTML is built from
// strings and user-supplied values stay text.

import type {JSX} from "@solidjs/web";
import {IntlMessageFormat} from "intl-messageformat";

import {intl} from "../../i18n.ts";

export function rich_t(
    descriptor: {defaultMessage: string},
    values: Record<string, string | number | ((chunks: JSX.Element[]) => JSX.Element)>,
): JSX.Element {
    // Catalogs are keyed by the English message, as in $t.
    const translated = intl.messages[descriptor.defaultMessage];
    const message = typeof translated === "string" ? translated : descriptor.defaultMessage;
    const formatted = new IntlMessageFormat(message, intl.locale).format<JSX.Element>(values);
    return <>{formatted}</>;
}

// The tag function most messages use.
export function bold(chunks: JSX.Element[]): JSX.Element {
    return <strong>{chunks}</strong>;
}
