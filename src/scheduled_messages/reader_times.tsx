// The time it will be for each reader of a message that is about to be
// scheduled, so that nobody is written to at night by mistake.

import "./reader_times.css";

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import type {ComposeRecipient} from "../compose/compose_recipient.ts";
import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";
import {UserPicture} from "../user_picture/user_picture.tsx";

import {message_readers, reader_time} from "./reader_times_data.ts";

export function ReaderTimes(props: {recipient: ComposeRecipient; time: Date}): JSX.Element {
    const {state} = use_app();
    return (
        <Show when={message_readers(props.recipient, state).length > 0}>
            <ul class="reader-times" aria-label={$t({defaultMessage: "Local time"})}>
                <For each={message_readers(props.recipient, state)} keyed={(user) => user.user_id}>
                    {(user) => (
                        <Show
                            when={reader_time(
                                user().timezone,
                                props.time,
                                state.user_settings.twenty_four_hour_time,
                            )}
                        >
                            {(local) => (
                                <li class="reader-times-row">
                                    <UserPicture
                                        class="reader-times-picture"
                                        user_id={user().user_id}
                                    />
                                    <span dir="auto" class="reader-times-name">
                                        {user().full_name}
                                    </span>
                                    <Show when={local().period !== "day"}>
                                        <span class="reader-times-late">
                                            {local().period === "night"
                                                ? $t({defaultMessage: "Night"})
                                                : $t({defaultMessage: "Late evening"})}
                                        </span>
                                    </Show>
                                    <span
                                        class={[
                                            "reader-times-time",
                                            {"reader-times-late": local().period !== "day"},
                                        ]}
                                    >
                                        <bdi>{local().text}</bdi>
                                    </span>
                                </li>
                            )}
                        </Show>
                    )}
                </For>
            </ul>
        </Show>
    );
}
