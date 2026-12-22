// Translated text with markup in it, such as a link or <kbd>, as
// zulip/zulip's {{#tr}} blocks with inline partials (Apache-2.0). Each
// tag in the message, such as <z-link>…</z-link>, is drawn by the
// function of its name, so the markup stays out of the translation. A
// string takes the place of an {argument}.

import type {JSX} from "@solidjs/web";
import {IntlMessageFormat} from "intl-messageformat";

import {intl} from "../../i18n.ts";

export function $t_jsx(
    descriptor: {defaultMessage: string; description?: string},
    values: Record<string, string | ((chunks: JSX.Element[]) => JSX.Element)>,
): JSX.Element {
    // As $t, the catalogs are keyed by the English message itself.
    const message = intl.messages[descriptor.defaultMessage] ?? descriptor.defaultMessage;
    return new IntlMessageFormat(message, intl.locale).format<JSX.Element>(values);
}
