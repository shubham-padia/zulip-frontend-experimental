// The notice above the compose box of a conversation that has
// scheduled messages, as zulip/zulip's scheduled_messages_feed_ui.ts
// and scheduled_messages_indicator.hbs (Apache-2.0).

import "./scheduled_messages_indicator.css";
import "../controls/text_link.css";

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {$t_parts} from "../i18n.ts";
import {CalendarClockIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";

import {scheduled_messages_for_narrow} from "./scheduled_messages_data.ts";

export function ScheduledMessagesIndicator(props: {narrow: Narrow}): JSX.Element {
    const {state} = use_app();
    const count = (): number => scheduled_messages_for_narrow(state, props.narrow).length;
    return (
        <Show when={count() > 0}>
            <p
                class={[
                    "scheduled-messages-indicator",
                    {"scheduled-messages-indicator-one": count() === 1},
                ]}
            >
                <CalendarClockIcon class="scheduled-messages-indicator-icon" />
                <span>
                    <For
                        each={$t_parts<JSX.Element>(
                            {
                                defaultMessage:
                                    "You have <z-link>{scheduled_message_count, plural, =1 {1 scheduled message} other {# scheduled messages}}</z-link> for this conversation.",
                            },
                            {
                                scheduled_message_count: count(),
                                "z-link": (parts) => (
                                    <a
                                        dir="auto"
                                        class="text-link text-link-strong"
                                        href="#scheduled"
                                    >
                                        {parts}
                                    </a>
                                ),
                            },
                        )}
                    >
                        {(part) => part}
                    </For>
                </span>
            </p>
        </Show>
    );
}
