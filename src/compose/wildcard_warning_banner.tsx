// The warning before a wildcard mention notifies a large channel, as
// zulip/zulip's compose_banner/stream_wildcard_warning.hbs
// (Apache-2.0). The user sends past it with "Yes, send", or edits
// the message.

import "./wildcard_warning_banner.css";

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";

import type {WildcardWarning} from "./compose_validate.ts";

export function WildcardWarningBanner(props: {
    warning: WildcardWarning;
    on_confirm: () => void;
}): JSX.Element {
    // Zulip's text has the count and the mention in bold, which $t,
    // returning a string, cannot carry.
    const message = (): string =>
        $t(
            {
                defaultMessage:
                    "Are you sure you want to send @-mention notifications to the {subscriber_count} users subscribed to #{channel_name}? If not, please edit your message to remove the @{wildcard_mention} mention.",
            },
            {
                subscriber_count: props.warning.subscriber_count,
                channel_name: props.warning.channel_name,
                wildcard_mention: props.warning.wildcard_mention,
            },
        );
    return (
        <div class="compose-banner compose-banner-warning" role="alert">
            <p class="compose-banner-text">{message()}</p>
            <button type="button" class="compose-banner-button" onClick={props.on_confirm}>
                {$t({defaultMessage: "Yes, send"})}
            </button>
        </div>
    );
}
