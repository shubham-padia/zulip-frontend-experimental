// Translated text with markup in it, such as a link or <kbd>, as
// zulip/zulip's {{#tr}} blocks with inline partials (Apache-2.0). Each
// tag in the message, such as <z-link>…</z-link>, is drawn by the
// function of its name, so the markup stays out of the translation,
// no HTML is built from strings, and user-supplied values stay text.
// A string or number takes the place of an {argument}.

import type {JSX} from "@solidjs/web";
import {IntlMessageFormat} from "intl-messageformat";

import {intl} from "./i18n.ts";

export function $t_jsx(
    descriptor: {defaultMessage: string; description?: string},
    values: Record<string, string | number | ((chunks: JSX.Element[]) => JSX.Element)>,
): JSX.Element {
    // As $t, the catalogs are keyed by the English message itself.
    const translated = intl.messages[descriptor.defaultMessage];
    const message = typeof translated === "string" ? translated : descriptor.defaultMessage;
    const formatted = new IntlMessageFormat(message, intl.locale).format<JSX.Element>(values);
    return <>{formatted}</>;
}

// The tag function that most messages use.
export function bold(chunks: JSX.Element[]): JSX.Element {
    return <strong>{chunks}</strong>;
}
