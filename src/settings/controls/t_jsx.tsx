// Translated text with markup in it, such as a link or <kbd>, as
// zulip/zulip's {{#tr}} blocks with inline partials (Apache-2.0). Each
// tag in the message, such as <z-link>…</z-link>, is drawn by the
// function of its name, so the markup stays out of the translation.

import {createIntl} from "@formatjs/intl";
import type {JSX} from "@solidjs/web";

import {intl} from "../../i18n.ts";

// The app's intl, with JSX for the parts tags draw.
const jsx_intl = createIntl<JSX.Element>({
    locale: intl.locale,
    defaultLocale: intl.defaultLocale,
    messages: intl.messages,
    onError: intl.onError,
});

export function $t_jsx(
    descriptor: {defaultMessage: string; description?: string},
    tags: Record<string, (chunks: JSX.Element[]) => JSX.Element>,
): JSX.Element {
    const message = {...descriptor, id: descriptor.defaultMessage};
    return jsx_intl.formatMessage(message, tags);
}
