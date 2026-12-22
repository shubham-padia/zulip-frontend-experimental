// The banner of a feed that does not mark messages as read as the
// user scrolls, as zulip/zulip's web/templates/unread_banner/
// (Apache-2.0). It says why, and offers to mark the view's messages
// as read.

import "./mark_read_banner.css";

import type {JSX} from "@solidjs/web";

import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";

import type {NotMarkingReason} from "./read_policy.ts";

function banner_text(reason: NotMarkingReason): string {
    if (reason === "setting_never") {
        return $t({defaultMessage: "Messages will not be automatically marked as read."});
    }
    if (reason === "not_conversation_view") {
        return $t({
            defaultMessage:
                "Messages will not be automatically marked as read because this is not a conversation view.",
        });
    }
    return $t({
        defaultMessage: "To preserve your reading state, this view does not mark messages as read.",
    });
}

export function MarkReadBanner(props: {
    reason: NotMarkingReason;
    on_mark_as_read: () => void;
    on_dismiss: () => void;
}): JSX.Element {
    return (
        <div class="mark-read-banner" role="status">
            <p class="mark-read-banner-text">{banner_text(props.reason)}</p>
            <Button
                variant="quiet"
                size="small"
                onClick={() => {
                    props.on_mark_as_read();
                }}
            >
                {$t({defaultMessage: "Mark as read"})}
            </Button>
            <button
                type="button"
                class="mark-read-banner-dismiss"
                aria-label={$t({defaultMessage: "Dismiss"})}
                data-tooltip={$t({defaultMessage: "Dismiss"})}
                onClick={() => {
                    props.on_dismiss();
                }}
            >
                <CloseIcon class="mark-read-banner-dismiss-icon" />
            </button>
        </div>
    );
}
