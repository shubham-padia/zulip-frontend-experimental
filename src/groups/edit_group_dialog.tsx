// The dialog to change a group's name and description, as the web
// app's change_user_group_info_modal.hbs.

import type {JSX} from "@solidjs/web";
import {Show, createUniqueId} from "solid-js";

import {TextArea} from "../controls/text_area.tsx";
import {create_form_value} from "../forms/form_value.ts";
import {$t} from "../i18n.ts";
import {SettingsDialog, focus_text_end} from "../settings/controls/settings_dialog.tsx";
import {SettingsField, SettingsTextInput} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import type {UserGroup} from "../state/types.ts";
import {get_display_group_name} from "../state/user_groups.ts";

// As the web app's max_user_group_name_length.
export const max_user_group_name_length = 100;

export function EditGroupDialog(props: {
    group: UserGroup;
    // Where the cursor starts.
    focus: "name" | "description";
    // For a deactivated group whose name is wanted for a new one.
    only_name?: boolean;
    on_close: () => void;
}): JSX.Element {
    const {actions} = use_app();
    const name_id = createUniqueId();
    const description_id = createUniqueId();
    const [name, set_name] = create_form_value(() => props.group.name);
    const [description, set_description] = create_form_value(() => props.group.description);
    const changes = (): {name?: string; description?: string} => ({
        ...(name().trim() !== props.group.name && {name: name().trim()}),
        ...(description().trim() !== props.group.description && {
            description: description().trim(),
        }),
    });
    return (
        <SettingsDialog
            title={
                props.only_name === true
                    ? $t(
                          {defaultMessage: "Rename {group_name} (deactivated)"},
                          {group_name: props.group.name},
                      )
                    : $t(
                          {defaultMessage: "Edit {group_name}"},
                          {group_name: get_display_group_name(props.group.name)},
                      )
            }
            submit_label={$t({defaultMessage: "Save changes"})}
            submit_disabled={name().trim() === "" || Object.keys(changes()).length === 0}
            on_submit={async () => actions.update_user_group(props.group.id, changes())}
            on_open={(dialog) => {
                focus_text_end(dialog, props.focus === "name" ? name_id : description_id);
            }}
            on_close={props.on_close}
        >
            <SettingsField label={$t({defaultMessage: "User group name"})} for_id={name_id}>
                <SettingsTextInput
                    id={name_id}
                    autocomplete="off"
                    maxlength={max_user_group_name_length}
                    value={name()}
                    on_input={set_name}
                />
            </SettingsField>
            <Show when={props.only_name !== true}>
                <SettingsField
                    label={$t({defaultMessage: "User group description"})}
                    for_id={description_id}
                >
                    <TextArea
                        id={description_id}
                        value={description()}
                        on_input={set_description}
                    />
                </SettingsField>
            </Show>
        </SettingsDialog>
    );
}
