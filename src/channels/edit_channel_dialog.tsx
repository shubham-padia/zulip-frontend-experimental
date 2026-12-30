// The dialog to change a channel's name and description, as the web
// app's change_stream_info_modal.hbs. Descriptions are one line, so
// Enter saves.

import "./channel_settings.css";
import type {JSX} from "@solidjs/web";
import {Show, createSignal, createUniqueId} from "solid-js";

import {update_channel} from "../api/channels.ts";
import {ApiError} from "../api/client.ts";
import {UserError} from "../api/error_text.ts";
import {NotedField} from "../controls/noted_field.tsx";
import {TextArea, one_line_formats} from "../controls/text_area.tsx";
import {create_form_value} from "../forms/form_value.ts";
import {$t} from "../i18n.ts";
import {SettingsDialog, focus_text_end} from "../settings/controls/settings_dialog.tsx";
import {SettingsField} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {get_sub} from "../state/find_by_name.ts";
import type {ChannelInfo} from "../state/types.ts";

import {ChannelNameConflict} from "./channel_name_conflict.tsx";

type EditChannelField = "name" | "description";

const field_ids: Record<EditChannelField, string> = {
    name: "change_stream_name",
    description: "change_stream_description",
};

export function EditChannelDialog(props: {
    channel: ChannelInfo;
    focus: EditChannelField;
    on_close: () => void;
}): JSX.Element {
    // The archived channel to rename first, to free the name chosen
    // for this one.
    const [renaming, set_renaming] = createSignal<ChannelInfo>();
    return (
        <Show
            when={renaming()}
            keyed
            fallback={
                <EditChannelForm
                    channel={props.channel}
                    focus={props.focus}
                    on_rename={set_renaming}
                    on_close={props.on_close}
                />
            }
        >
            {(channel) => (
                <EditChannelForm
                    channel={channel}
                    focus="name"
                    on_rename={set_renaming}
                    on_close={props.on_close}
                />
            )}
        </Show>
    );
}

function EditChannelForm(props: {
    channel: ChannelInfo;
    focus: EditChannelField;
    on_rename: (channel: ChannelInfo) => void;
    on_close: () => void;
}): JSX.Element {
    const {state, account} = use_app();
    const [name, set_name] = create_form_value(() => props.channel.name);
    const name_error_id = createUniqueId();
    const [description, set_description] = create_form_value(() => props.channel.description);
    // The name that the server refused because another channel has it.
    const [taken_name, set_taken_name] = createSignal<string>();
    const changes = (): Record<string, string> => ({
        ...(name().trim() !== props.channel.name && {new_name: name().trim()}),
        ...(description().trim() !== props.channel.description && {
            description: description().trim(),
        }),
    });
    const title = (): string =>
        props.channel.is_archived
            ? $t(
                  {defaultMessage: "Edit #{channel_name} (archived)"},
                  {channel_name: props.channel.name},
              )
            : $t({defaultMessage: "Edit #{channel_name}"}, {channel_name: props.channel.name});
    return (
        <SettingsDialog
            title={title()}
            submit_label={$t({defaultMessage: "Save changes"})}
            submit_disabled={Object.keys(changes()).length === 0 || name().trim() === ""}
            on_submit={async () => {
                set_taken_name(undefined);
                try {
                    await update_channel(account, props.channel.stream_id, changes());
                } catch (request_error) {
                    if (
                        request_error instanceof ApiError &&
                        request_error.code === "CHANNEL_ALREADY_EXISTS"
                    ) {
                        set_taken_name(name().trim());
                        // The name's field shows it.
                        throw new UserError("");
                    }
                    throw request_error;
                }
            }}
            on_open={(dialog) => {
                focus_text_end(dialog, field_ids[props.focus]);
            }}
            on_close={props.on_close}
        >
            <SettingsField label={$t({defaultMessage: "Channel name"})} for_id="change_stream_name">
                <NotedField
                    kind="error"
                    note_id={name_error_id}
                    has_note={taken_name() !== undefined}
                    note={
                        <Show when={taken_name()}>
                            {(taken) => (
                                <Show
                                    when={get_sub(taken(), state)}
                                    fallback={$t({
                                        defaultMessage: "A channel with this name already exists.",
                                    })}
                                >
                                    {(channel) => (
                                        <ChannelNameConflict
                                            channel={channel()}
                                            on_follow={props.on_close}
                                            on_rename={() => {
                                                props.on_rename(channel());
                                            }}
                                        />
                                    )}
                                </Show>
                            )}
                        </Show>
                    }
                >
                    <input
                        id="change_stream_name"
                        aria-invalid={taken_name() === undefined ? undefined : "true"}
                        aria-describedby={taken_name() === undefined ? undefined : name_error_id}
                        class="field-input settings-text-input channel-settings-dialog-input"
                        type="text"
                        value={name()}
                        maxlength={state.realm.max_stream_name_length}
                        onInput={(event) => {
                            set_name(event.currentTarget.value);
                        }}
                    />
                </NotedField>
            </SettingsField>
            <SettingsField
                label={$t({defaultMessage: "Description"})}
                for_id="change_stream_description"
                help_url="/help/change-the-channel-description"
            >
                <TextArea
                    formats={one_line_formats}
                    id="change_stream_description"
                    class="channel-settings-dialog-input"
                    rows={4}
                    value={description()}
                    maxlength={state.realm.max_stream_description_length}
                    on_input={set_description}
                    on_keydown={(event) => {
                        if (event.key === "Enter") {
                            event.preventDefault();
                        }
                    }}
                />
            </SettingsField>
        </SettingsDialog>
    );
}
