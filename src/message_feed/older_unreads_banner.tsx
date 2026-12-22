// Offers to go to a conversation's older unread messages, as
// zulip/zulip's popup_banners.open_found_missing_unreads_banner
// (Apache-2.0).

import "../popup_banners/popup_banners.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";

import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";

export function OlderUnreadsBanner(props: {on_jump: () => void}): JSX.Element {
    const [closed, set_closed] = createSignal(false);
    return (
        <Show when={!closed()}>
            <div class="popup-banners">
                <div class="popup-banner popup-banner-warning" role="status">
                    <span class="popup-banner-label">
                        {$t({
                            defaultMessage:
                                "This conversation also has older unread messages. Jump to first unread message?",
                        })}
                    </span>
                    <button
                        type="button"
                        class="popup-banner-button"
                        onClick={() => {
                            props.on_jump();
                        }}
                    >
                        {$t({defaultMessage: "Jump"})}
                    </button>
                    <button
                        type="button"
                        class="popup-banner-close"
                        aria-label={$t({defaultMessage: "Close"})}
                        onClick={() => {
                            set_closed(true);
                        }}
                    >
                        <CloseIcon class="popup-banner-close-icon" />
                    </button>
                </div>
            </div>
        </Show>
    );
}
