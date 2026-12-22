// The dialog to change a channel's name and description, as the web
// app's change_stream_info_modal.hbs. Descriptions are one line, so
// Enter saves.

import "./channel_settings.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";

import {update_channel} from "../api/channels.ts";
import {ApiError} from "../api/client.ts";
import {create_form_value} from "../forms/form_value.ts";
import {$t} from "../i18n.ts";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {SettingsField} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import type {ChannelInfo} from "../state/types.ts";

export function EditChannelDialog(props: {
    channel: ChannelInfo;
    on_close: () => void;
}): JSX.Element {
    const {state, account} = use_app();
    const [name, set_name] = create_form_value(() => props.channel.name);
    const [description, set_description] = create_form_value(() => props.channel.description);
    const [name_error, set_name_error] = createSignal<string>();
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
                set_name_error(undefined);
                try {
                    await update_channel(account, props.channel.stream_id, changes());
                } catch (request_error) {
                    if (
                        request_error instanceof ApiError &&
                        request_error.code === "CHANNEL_ALREADY_EXISTS"
                    ) {
                        set_name_error(
                            $t({defaultMessage: "A channel with this name already exists."}),
                        );
                    }
                    throw request_error;
                }
            }}
            on_close={props.on_close}
        >
            <SettingsField label={$t({defaultMessage: "Channel name"})} for_id="change_stream_name">
                <input
                    id="change_stream_name"
                    class="settings-text-input channel-settings-dialog-input"
                    type="text"
                    value={name()}
                    maxlength={state.realm.max_stream_name_length}
                    onInput={(event) => {
                        set_name(event.currentTarget.value);
                    }}
                />
                <Show when={name_error()}>
                    {(message) => <p class="channel-settings-field-error">{message()}</p>}
                </Show>
            </SettingsField>
            <SettingsField
                label={$t({defaultMessage: "Description"})}
                for_id="change_stream_description"
                help_url="/help/change-the-channel-description"
            >
                <textarea
                    id="change_stream_description"
                    class="settings-textarea channel-settings-dialog-input"
                    rows={4}
                    value={description()}
                    maxlength={state.realm.max_stream_description_length}
                    onInput={(event) => {
                        set_description(event.currentTarget.value);
                    }}
                    onKeyDown={(event) => {
                        if (event.key === "Enter") {
                            event.preventDefault();
                        }
                    }}
                />
            </SettingsField>
        </SettingsDialog>
    );
}
