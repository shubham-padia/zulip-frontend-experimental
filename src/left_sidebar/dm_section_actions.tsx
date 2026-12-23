// The controls beside the left sidebar's "Direct messages" heading,
// as the web app's left_sidebar.hbs: a link to the feed of all direct
// messages, and a button that starts a new direct message.

import "./dm_section_actions.css";

import type {JSX} from "@solidjs/web";

import {IconButton, IconButtonLink} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {AllMessagesIcon, PlusIcon} from "../icons.tsx";
import {is_dm_feed} from "../narrow_place.ts";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import type {AppState} from "../state/types.ts";

import {start_message, use_close_sidebar} from "./start_message.ts";

// The narrow of all direct messages, is:dm.
export const dm_feed_hash = "#narrow/is/dm";

export function start_direct_message(state: AppState, narrow: Narrow | undefined): void {
    start_message(
        state,
        {
            message_type: "dm",
            trigger: "new_direct_message",
            keep_composebox_empty: true,
        },
        {narrow, fallback_hash: dm_feed_hash},
    );
}

export function DmSectionActions(props: {narrow: Narrow | undefined}): JSX.Element {
    const {state} = use_app();
    const close_sidebar = use_close_sidebar();
    const feed_label = (): string => $t({defaultMessage: "Direct message feed"});
    const new_label = (): string => $t({defaultMessage: "Start a new DM"});
    return (
        <span class="dm-section-actions">
            <IconButtonLink
                icon={AllMessagesIcon}
                size="small"
                class="dm-section-action"
                href={dm_feed_hash}
                label={feed_label()}
                data-tooltip-hotkey="Shift P"
                aria-current={is_dm_feed(props.narrow) ? "page" : undefined}
            />
            <IconButton
                icon={PlusIcon}
                size="small"
                class="dm-section-action dm-section-new-dm"
                label={new_label()}
                data-tooltip-hotkey="X"
                onClick={() => {
                    close_sidebar();
                    start_direct_message(state, props.narrow);
                }}
            />
        </span>
    );
}
