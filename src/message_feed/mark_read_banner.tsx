// The banner of a feed that does not mark messages as read as the
// user scrolls, as zulip/zulip's web/templates/unread_banner/
// (Apache-2.0). It says why, and offers to mark the view's messages
// as read.

import "./mark_read_banner.css";
import "../controls/text_link.css";

import type {JSX} from "@solidjs/web";

import {Button} from "../controls/button.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {$t_jsx} from "../t_jsx.tsx";

import type {NotMarkingReason} from "./read_policy.ts";

const change_setting_link = (chunks: JSX.Element[]): JSX.Element => (
    <a class="text-link" href="#settings/preferences">
        {chunks}
    </a>
);

function banner_text(reason: NotMarkingReason): JSX.Element {
    if (reason === "setting_never") {
        return $t_jsx(
            {
                defaultMessage:
                    "Messages will not be automatically marked as read. <z-link>Change setting</z-link>",
            },
            {"z-link": change_setting_link},
        );
    }
    if (reason === "not_conversation_view") {
        return $t_jsx(
            {
                defaultMessage:
                    "Messages will not be automatically marked as read because this is not a <z-conversation-view>conversation</z-conversation-view> view. <z-link>Change setting</z-link>",
            },
            {
                "z-conversation-view": (chunks) => (
                    <a
                        class="text-link"
                        href="/help/reading-conversations"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        {chunks}
                    </a>
                ),
                "z-link": change_setting_link,
            },
        );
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
        <div class="mark-read-banner-area">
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
                <IconButton
                    class="mark-read-banner-dismiss"
                    label={$t({defaultMessage: "Dismiss"})}
                    icon={CloseIcon}
                    tone="inherit"
                    onClick={() => {
                        props.on_dismiss();
                    }}
                />
            </div>
        </div>
    );
}
