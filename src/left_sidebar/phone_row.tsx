// What a channel and a direct message conversation say in the lists of
// a phone's Channels tab: the name with the time of the last message,
// over a line about that message and what is unread.

import "./phone_row.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {format_compact_time} from "../message_feed/time_format.ts";
import {use_app} from "../state/app_context.ts";

export function PhoneRowText(props: {
    name: JSX.Element;
    // Of the last message, in seconds since the epoch, if the app has it.
    timestamp: number | undefined;
    today: Date;
    // About the last message. Without it, the marks are beside the name.
    detail: string | undefined;
    marks: JSX.Element;
}): JSX.Element {
    const {state} = use_app();
    return (
        <span class="phone-row-text">
            <span class="phone-row-line">
                <span dir="auto" class="phone-row-name">
                    {props.name}
                </span>
                <Show when={props.timestamp}>
                    {(timestamp) => (
                        <time class="phone-row-time">
                            {format_compact_time(
                                timestamp(),
                                props.today,
                                state.user_settings.twenty_four_hour_time,
                            )}
                        </time>
                    )}
                </Show>
                <Show when={props.detail === undefined}>{props.marks}</Show>
            </span>
            <Show when={props.detail !== undefined}>
                <span class="phone-row-line">
                    <span dir="auto" class="phone-row-detail">
                        {props.detail}
                    </span>
                    {props.marks}
                </span>
            </Show>
        </span>
    );
}
