// The name of a new channel, with what is wrong with it.

import type {JSX} from "@solidjs/web";
import {Show, createUniqueId} from "solid-js";

import {NotedField} from "../controls/noted_field.tsx";
import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";
import type {ChannelInfo} from "../state/types.ts";

import {ChannelNameConflict} from "./channel_name_conflict.tsx";

export function ChannelNameField(props: {
    ref: (element: HTMLInputElement) => void;
    name: string;
    // Whether to say that the channel needs a name.
    is_missing: boolean;
    conflicting_channel: ChannelInfo | undefined;
    // Whether a channel that the user cannot see has the name.
    is_hidden_channel: boolean;
    on_input: (name: string) => void;
    on_enter: () => void;
    // Renames the archived channel that has the name.
    on_rename: (channel: ChannelInfo) => void;
}): JSX.Element {
    const {state} = use_app();
    const name_id = createUniqueId();
    const name_error_id = createUniqueId();
    const has_error = (): boolean =>
        props.is_missing || props.conflicting_channel !== undefined || props.is_hidden_channel;
    return (
        <div class="create-channel-field">
            <label class="create-channel-label" for={name_id}>
                {$t({defaultMessage: "Channel name"})}
            </label>
            <NotedField
                kind="error"
                note_id={name_error_id}
                has_note={has_error()}
                note={
                    <Show
                        when={props.conflicting_channel}
                        fallback={
                            props.is_hidden_channel
                                ? $t({
                                      defaultMessage: "A channel with this name already exists.",
                                  })
                                : $t({
                                      defaultMessage: "Choose a name for the new channel.",
                                  })
                        }
                    >
                        {(channel) => (
                            <ChannelNameConflict
                                channel={channel()}
                                on_rename={() => {
                                    props.on_rename(channel());
                                }}
                            />
                        )}
                    </Show>
                }
            >
                <input
                    ref={(element) => {
                        props.ref(element);
                    }}
                    id={name_id}
                    class="field-input"
                    type="text"
                    autocomplete="off"
                    autofocus={true}
                    maxlength={state.realm.max_stream_name_length}
                    value={props.name}
                    aria-invalid={has_error() ? "true" : undefined}
                    aria-describedby={has_error() ? name_error_id : undefined}
                    onInput={(event) => {
                        props.on_input(event.currentTarget.value);
                    }}
                    onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.isComposing) {
                            event.preventDefault();
                            props.on_enter();
                        }
                    }}
                />
            </NotedField>
        </div>
    );
}
