// Organization settings: Default channels, as zulip/zulip's
// settings_streams.ts and default_streams_list_admin.hbs
// (Apache-2.0). New users join these channels; administrators add
// and remove them, and everyone else sees the list.

import "./org_lists.css";
import "./default_channels.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal} from "solid-js";

import {UserError} from "../../api/error_text.ts";
import {$t} from "../../i18n.ts";
import {CloseIcon, TrashIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import {is_organization_admin} from "../../state/permissions.ts";
import {
    add_default_channel,
    read_channels,
    read_default_channel_ids,
    remove_default_channel,
} from "../api/channels.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsListIntro} from "../controls/settings_list.tsx";
import {SettingsListHeader} from "../controls/settings_list_header.tsx";
import {
    SettingsButton,
    SettingsFilterInput,
    SettingsSelect,
    error_message,
} from "../settings_controls.tsx";
import {SettingsTable} from "../settings_table.tsx";

import {ChannelPrivacyIcon} from "./org_list_parts.tsx";
import {compare_text, create_table_sort} from "./table_sort.ts";

// As the web app's "Add default channels" dialog: one channel picker
// per row, with a new empty row once the last one is chosen.
function AddDefaultChannelsDialog(props: {on_close: () => void}): JSX.Element {
    const {state, account} = use_app();
    const [chosen, set_chosen] = createSignal<number[]>([]);
    // As stream_data.get_default_stream_options: public, active
    // channels that are not default channels yet.
    const options = createMemo(() => {
        const default_ids = new Set(read_default_channel_ids(state.settings_data));
        return read_channels(state.settings_data).filter(
            (channel) =>
                !default_ids.has(channel.stream_id) &&
                !channel.invite_only &&
                channel.is_archived !== true,
        );
    });
    const rows = (): (number | undefined)[] => [...chosen(), undefined];

    const submit = async (): Promise<void> => {
        const results = await Promise.allSettled(
            chosen().map(async (stream_id) => {
                await add_default_channel(account, stream_id);
            }),
        );
        const failed = results.find((result) => result.status === "rejected");
        if (failed !== undefined) {
            throw new UserError(
                $t(
                    {defaultMessage: "Failed adding one or more channels: {error}"},
                    {error: error_message(failed.reason)},
                ),
            );
        }
    };

    return (
        <SettingsDialog
            title={$t({defaultMessage: "Add default channels"})}
            help_url="/help/set-default-channels-for-new-users"
            submit_label={$t({defaultMessage: "Add"})}
            submit_disabled={chosen().length === 0}
            on_submit={submit}
            on_close={props.on_close}
        >
            <div class="default-channel-choices">
                <For each={rows()} keyed={false}>
                    {(stream_id, index) => (
                        <div class="default-channel-choice">
                            <SettingsSelect
                                class="default-channel-choice-select"
                                label={$t({defaultMessage: "Select channel"})}
                                value={stream_id() === undefined ? "" : String(stream_id())}
                                options={[
                                    {value: "", label: $t({defaultMessage: "Select channel"})},
                                    ...options()
                                        .filter(
                                            (channel) =>
                                                channel.stream_id === stream_id() ||
                                                !chosen().includes(channel.stream_id),
                                        )
                                        .map((channel) => ({
                                            value: String(channel.stream_id),
                                            label: channel.name,
                                        })),
                                ]}
                                on_change={(value) => {
                                    const next = [...chosen()];
                                    if (value === "") {
                                        next.splice(index, 1);
                                    } else {
                                        next[index] = Number(value);
                                    }
                                    set_chosen(next);
                                }}
                            />
                            <SettingsIconButton
                                label={$t({defaultMessage: "Delete"})}
                                icon={TrashIcon}
                                intent="danger"
                                disabled={stream_id() === undefined}
                                on_click={() => {
                                    set_chosen(
                                        chosen().filter((_id, position) => position !== index),
                                    );
                                }}
                            />
                        </div>
                    )}
                </For>
            </div>
        </SettingsDialog>
    );
}

export function DefaultChannelsSettings(): JSX.Element {
    const {state, account} = use_app();
    const [filter, set_filter] = createSignal("");
    const [adding, set_adding] = createSignal(false);
    const [removing, set_removing] = createSignal<number | undefined>(undefined);
    const [failure, set_failure] = createSignal<string | undefined>(undefined);
    const sort = create_table_sort<"name">("name");
    const is_admin = (): boolean => is_organization_admin(state);

    const default_channels = createMemo(() => {
        const default_ids = new Set(read_default_channel_ids(state.settings_data));
        return read_channels(state.settings_data).filter((channel) =>
            default_ids.has(channel.stream_id),
        );
    });
    const rows = createMemo(() => {
        const query = filter().trim().toLowerCase();
        return sort.sort(
            default_channels().filter((channel) => channel.name.toLowerCase().includes(query)),
            {name: (a, b) => compare_text(a.name, b.name)},
        );
    });

    const remove = async (stream_id: number): Promise<void> => {
        set_removing(stream_id);
        set_failure(undefined);
        try {
            await remove_default_channel(account, stream_id);
        } catch (error) {
            set_failure(error_message(error));
        } finally {
            set_removing(undefined);
        }
    };

    return (
        <div class="default-channels-settings">
            <SettingsListIntro>
                {$t({
                    defaultMessage:
                        "Configure the default channels new users are subscribed to when joining your organization.",
                })}
            </SettingsListIntro>
            <SettingsListHeader title={$t({defaultMessage: "Default channels"})}>
                <Show when={failure()}>
                    {(message) => (
                        <span class="settings-save-status settings-save-status-failed" role="alert">
                            {message()}
                        </span>
                    )}
                </Show>
                <Show when={is_admin()}>
                    <SettingsButton
                        variant="quiet"
                        on_click={() => {
                            set_adding(true);
                        }}
                    >
                        {$t({defaultMessage: "Add channel"})}
                    </SettingsButton>
                </Show>
                <SettingsFilterInput
                    value={filter()}
                    on_input={set_filter}
                    placeholder={$t({defaultMessage: "Filter"})}
                />
            </SettingsListHeader>
            <SettingsTable
                label={$t({defaultMessage: "Default channels"})}
                columns={[
                    {label: $t({defaultMessage: "Name"}), sort: sort.column("name")},
                    ...(is_admin()
                        ? [
                              {
                                  label: "",
                                  class: "settings-table-actions-column",
                              },
                          ]
                        : []),
                ]}
                has_rows={rows().length > 0}
                empty_message={
                    default_channels().length > 0
                        ? $t({defaultMessage: "No default channels match your current filter."})
                        : $t({defaultMessage: "There are no default channels."})
                }
            >
                <For each={rows()}>
                    {(channel) => (
                        <tr
                            class="settings-table-row default-channel-row"
                            data-stream-id={channel.stream_id}
                        >
                            <td class="settings-table-cell">
                                <span class="org-list-channel">
                                    <ChannelPrivacyIcon
                                        channel={channel}
                                        class="org-list-channel-icon"
                                    />
                                    <span dir="auto" class="org-list-channel-name">
                                        {channel.name}
                                    </span>
                                </span>
                            </td>
                            <Show when={is_admin()}>
                                <td class="settings-table-cell">
                                    <div class="settings-table-actions">
                                        <SettingsIconButton
                                            label={$t({defaultMessage: "Remove from default"})}
                                            icon={CloseIcon}
                                            intent="danger"
                                            class="default-channel-remove-button"
                                            disabled={removing() === channel.stream_id}
                                            on_click={() => {
                                                void remove(channel.stream_id);
                                            }}
                                        />
                                    </div>
                                </td>
                            </Show>
                        </tr>
                    )}
                </For>
            </SettingsTable>
            <Show when={adding()}>
                <AddDefaultChannelsDialog
                    on_close={() => {
                        set_adding(false);
                    }}
                />
            </Show>
        </div>
    );
}
