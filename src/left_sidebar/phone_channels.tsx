// The screen of a phone's Channels tab, with the left sidebar's content
// in two lists: the views and channels, and the direct messages. A
// spectator has no direct messages, and so only the first one.

import "./left_sidebar.css";
import "./phone_channels.css";

import type {JSX} from "@solidjs/web";
import {Show, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import {Tabs} from "../layout/tabs.tsx";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {shared_unread_counts} from "../state/unread_counts.ts";

import {LeftSidebar} from "./left_sidebar.tsx";
import {PhoneDms} from "./phone_dms.tsx";
import type {PhoneList} from "./phone_list.ts";

export function PhoneChannels(props: {
    narrow: Narrow | undefined;
    hash: string;
    list: PhoneList;
    // Whether the screen shows, and not just waits.
    is_open: boolean;
    on_list: (list: PhoneList) => void;
}): JSX.Element {
    const {state} = use_app();
    const {counts} = shared_unread_counts(state);
    const panel_id = createUniqueId();
    const shows_dms = (): boolean => props.list === "direct_messages" && !state.is_spectator;
    return (
        <div class="phone-channels">
            <Show when={!state.is_spectator}>
                <Tabs
                    class="phone-channels-tabs"
                    label={$t({defaultMessage: "Channels and topics"})}
                    value={props.list}
                    tabs={[
                        {key: "channels", label: $t({defaultMessage: "Channels"})},
                        {
                            key: "direct_messages",
                            label: $t({defaultMessage: "Direct messages"}),
                            count: counts().direct_messages,
                        },
                    ]}
                    panel_id={panel_id}
                    on_change={props.on_list}
                />
            </Show>
            <div
                id={panel_id}
                class="phone-channels-panel"
                role={state.is_spectator ? undefined : "tabpanel"}
            >
                {/* Stays, with its filter and where it is scrolled to. */}
                <div class="phone-channels-list" hidden={shows_dms()}>
                    <LeftSidebar
                        narrow={props.narrow}
                        hash={props.hash}
                        is_phone_screen
                        is_phone_screen_shown={props.is_open && !shows_dms()}
                    />
                </div>
                <Show when={shows_dms()}>
                    <PhoneDms narrow={props.narrow} />
                </Show>
            </div>
        </div>
    );
}
