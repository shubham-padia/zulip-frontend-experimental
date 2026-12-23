// Offers to go to a conversation's older unread messages, as
// zulip/zulip's popup_banners.open_found_missing_unreads_banner
// (Apache-2.0).

import "../controls/frame_banner.css";
import "../popup_banners/popup_banners.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";

import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {CircleAlertIcon, CloseIcon} from "../icons.tsx";

export function OlderUnreadsBanner(props: {on_jump: () => void}): JSX.Element {
    const [closed, set_closed] = createSignal(false);
    return (
        <Show when={!closed()}>
            <div class="popup-banners">
                <div
                    class="popup-banner frame-banner frame-banner-warning frame-colors"
                    role="status"
                >
                    <CircleAlertIcon class="frame-banner-icon" />
                    <span class="popup-banner-label">
                        {$t({
                            defaultMessage:
                                "This conversation also has older unread messages. Jump to first unread message?",
                        })}
                    </span>
                    <button
                        type="button"
                        class="frame-banner-button popup-banner-button"
                        onClick={() => {
                            props.on_jump();
                        }}
                    >
                        {$t({defaultMessage: "Jump"})}
                    </button>
                    <IconButton
                        class="popup-banner-close"
                        label={$t({defaultMessage: "Close"})}
                        icon={CloseIcon}
                        onClick={() => {
                            set_closed(true);
                        }}
                    />
                </div>
            </div>
        </Show>
    );
}
