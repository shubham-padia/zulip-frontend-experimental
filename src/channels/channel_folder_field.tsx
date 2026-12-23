// The choice of a channel's folder, in its settings and when creating
// it, as zulip/zulip's channel_folder.hbs and stream_settings_
// components.set_up_folder_dropdown_widget (Apache-2.0): a list of
// the folders, where administrators also create, manage and delete
// them, and others see what is in them.

import "./channel_settings.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Match, Show, Switch, createMemo, createSignal} from "solid-js";

import {HelpLink} from "../controls/help_link.tsx";
import {$t} from "../i18n.ts";
import {FolderCogIcon, PreviewIcon, TrashIcon} from "../icons.tsx";
import type {ChannelFolderSettings} from "../settings/api/channel_folders.ts";
import {read_channel_folders} from "../settings/api/channel_folders.ts";
import type {
    SettingsDropdownOption,
    SettingsDropdownOptionAction,
} from "../settings/controls/settings_dropdown.tsx";
import {SettingsDropdown} from "../settings/controls/settings_dropdown.tsx";
import {
    CreateFolderDialog,
    DeleteFolderDialog,
    ManageFolderDialog,
} from "../settings/sections/channel_folder_dialogs.tsx";
import {SettingsButton, SettingsField} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {is_organization_admin} from "../state/permissions.ts";

// The feature level that added channel folders.
export const channel_folders_feature_level = 389;

const NO_FOLDER = -1;

type FolderDialog = {kind: "create"} | {kind: "manage" | "delete"; folder_id: number};

export function ChannelFolderField(props: {
    id: string;
    // The chosen folder's id, or null for none.
    folder_id: number | null;
    // The folder that the channel is in, or null. It is listed even
    // if it is archived.
    saved_folder_id: number | null;
    disabled?: boolean;
    on_change: (folder_id: number | null) => void;
}): JSX.Element {
    const {state} = use_app();
    const can_manage = (): boolean => is_organization_admin(state);
    const [dialog, set_dialog] = createSignal<FolderDialog | undefined>(undefined);
    const close_dialog = (): void => {
        set_dialog(undefined);
    };

    function folder_actions(folder_id: number): SettingsDropdownOptionAction[] {
        const manage: SettingsDropdownOptionAction = {
            label: can_manage()
                ? $t({defaultMessage: "Manage folder"})
                : $t({defaultMessage: "Preview folder"}),
            icon: can_manage() ? FolderCogIcon : PreviewIcon,
            on_click() {
                set_dialog({kind: "manage", folder_id});
            },
        };
        if (!can_manage()) {
            return [manage];
        }
        return [
            manage,
            {
                label: $t({defaultMessage: "Delete folder"}),
                icon: TrashIcon,
                intent: "danger",
                on_click() {
                    set_dialog({kind: "delete", folder_id});
                },
            },
        ];
    }

    const options = createMemo((): SettingsDropdownOption<number>[] => [
        {value: NO_FOLDER, name: $t({defaultMessage: "None"}), italic: true},
        ...Object.values(state.channel_folders)
            .filter((folder) => !folder.is_archived || folder.id === props.saved_folder_id)
            .toSorted((a, b) => a.order - b.order)
            .map((folder) => ({
                value: folder.id,
                name: folder.name,
                actions: folder.is_archived ? [] : folder_actions(folder.id),
            })),
    ]);

    const managed_folder = (): ChannelFolderSettings | undefined => {
        const current = dialog();
        return current?.kind === "manage"
            ? read_channel_folders(state.settings_data)?.find(
                  (folder) => folder.id === current.folder_id,
              )
            : undefined;
    };
    const deleted_folder_id = (): number | undefined => {
        const current = dialog();
        return current?.kind === "delete" ? current.folder_id : undefined;
    };

    return (
        <Show
            when={can_manage() || options().length > 1}
            fallback={
                <p class="channel-settings-no-folders">
                    {$t({
                        defaultMessage:
                            "There are no channel folders configured in this organization.",
                    })}{" "}
                    <HelpLink url="/help/channel-folders" />
                </p>
            }
        >
            <SettingsField
                label={$t({defaultMessage: "Channel folder"})}
                for_id={props.id}
                help_url="/help/channel-folders"
            >
                <div class="channel-settings-folder-row">
                    <SettingsDropdown
                        id={props.id}
                        value={props.folder_id ?? NO_FOLDER}
                        options={options()}
                        disabled={props.disabled === true}
                        on_change={(folder_id) => {
                            props.on_change(folder_id === NO_FOLDER ? null : folder_id);
                        }}
                    />
                    <Show when={can_manage()}>
                        <SettingsButton
                            variant="neutral"
                            on_click={() => {
                                set_dialog({kind: "create"});
                            }}
                        >
                            {$t({defaultMessage: "Create new folder"})}
                        </SettingsButton>
                    </Show>
                </div>
            </SettingsField>
            {/* Outside the form around the field, if there is one, for
                their own forms not to submit it. */}
            <Portal>
                <Switch>
                    <Match when={dialog()?.kind === "create"}>
                        <CreateFolderDialog on_close={close_dialog} on_created={props.on_change} />
                    </Match>
                    <Match when={managed_folder()}>
                        {(folder) => (
                            <ManageFolderDialog folder={folder()} on_close={close_dialog} />
                        )}
                    </Match>
                    <Match when={deleted_folder_id()}>
                        {(folder_id) => (
                            <DeleteFolderDialog
                                folder_id={folder_id()}
                                on_deleted={() => {
                                    if (props.folder_id === folder_id()) {
                                        props.on_change(props.saved_folder_id);
                                    }
                                }}
                                on_close={close_dialog}
                            />
                        )}
                    </Match>
                </Switch>
            </Portal>
        </Show>
    );
}
