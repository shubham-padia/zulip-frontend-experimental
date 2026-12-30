// Organization settings: Default channels, as zulip/zulip's
// settings_streams.ts and default_streams_list_admin.hbs
// (Apache-2.0). New users join these channels; administrators add
// and remove them, and everyone else sees the list.

import "./org_lists.css";
import "./default_channels.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId} from "solid-js";

import {UserError} from "../../api/error_text.ts";
import {ChannelTile} from "../../channels/channel_tile.tsx";
import {$t} from "../../i18n.ts";
import {CloseIcon, TrashIcon} from "../../icons.tsx";
import {RenderedText} from "../../rendered_markdown/rendered_text.tsx";
import {use_app} from "../../state/app_context.ts";
import {is_organization_admin} from "../../state/permissions.ts";
import type {ChannelInfo} from "../../state/types.ts";
import {add_default_channel, channels_by_name, remove_default_channel} from "../api/channels.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsDropdown} from "../controls/settings_dropdown.tsx";
import {SettingsIconButton} from "../controls/settings_icon_button.tsx";
import {SettingsListIntro} from "../controls/settings_list.tsx";
import {SettingsAddButton, SettingsListHeader} from "../controls/settings_list_header.tsx";
import {SettingsSortButton} from "../controls/settings_sort_button.tsx";
import {RichRowCell} from "../rich_rows.tsx";
import {error_message} from "../save_status.tsx";
import {FailureBanner, SettingsFilterInput} from "../settings_controls.tsx";
import {SettingsTable} from "../settings_table.tsx";

import {AdminOnlyBanner} from "./realm_section_shared.tsx";
import {compare_text, create_table_sort} from "./table_sort.ts";

// As the web app's "Add default channels" dialog: one channel picker
// per row, with a new empty row once the last one is chosen.
function AddDefaultChannelsDialog(props: {on_close: () => void}): JSX.Element {
    const {state, account} = use_app();
    const [chosen, set_chosen] = createSignal<number[]>([]);
    // As stream_data.get_default_stream_options: public, active
    // channels that are not default channels yet.
    const options = createMemo(() => {
        const default_ids = new Set(state.realm.realm_default_streams);
        return channels_by_name(state).filter(
            (channel) =>
                !default_ids.has(channel.stream_id) && !channel.invite_only && !channel.is_archived,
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
                            <SettingsDropdown
                                class="default-channel-choice-select"
                                label={$t({defaultMessage: "Select channel"})}
                                text_if_value_not_in_options={$t({
                                    defaultMessage: "Select channel",
                                })}
                                value={stream_id()}
                                options={options()
                                    .filter(
                                        (channel) =>
                                            channel.stream_id === stream_id() ||
                                            !chosen().includes(channel.stream_id),
                                    )
                                    .map((channel) => ({
                                        value: channel.stream_id,
                                        name: channel.name,
                                        channel,
                                    }))}
                                on_change={(value) => {
                                    const next = [...chosen()];
                                    next[index] = value;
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
        const default_ids = new Set(state.realm.realm_default_streams);
        return channels_by_name(state).filter((channel) => default_ids.has(channel.stream_id));
    });
    const rows = createMemo(() => {
        const query = filter().trim().toLowerCase();
        return sort.sort(
            default_channels().filter((channel) => channel.name.toLowerCase().includes(query)),
            {name: (a, b) => compare_text(a.name, b.name)},
        );
    });

    const remove = async ({stream_id, name}: ChannelInfo): Promise<void> => {
        set_removing(stream_id);
        set_failure(undefined);
        try {
            await remove_default_channel(account, stream_id);
        } catch (error) {
            set_failure(
                $t(
                    {defaultMessage: "Could not remove {name} from the default channels: {error}"},
                    {name, error: error_message(error)},
                ),
            );
        } finally {
            set_removing(undefined);
        }
    };

    const columns = createMemo(() => [
        {label: $t({defaultMessage: "Name"}), sort: sort.column("name")},
        ...(is_admin() ? [{label: $t({defaultMessage: "Actions"})}] : []),
    ]);

    return (
        <div>
            <AdminOnlyBanner />
            <SettingsListIntro>
                {$t({
                    defaultMessage:
                        "Configure the default channels new users are subscribed to when joining your organization.",
                })}
            </SettingsListIntro>
            <SettingsListHeader title={$t({defaultMessage: "Default channels"})}>
                <SettingsFilterInput
                    value={filter()}
                    on_input={set_filter}
                    label={$t({defaultMessage: "Filter default channels"})}
                />
                <SettingsSortButton columns={columns()} />
                <Show when={is_admin()}>
                    <SettingsAddButton
                        text={$t({defaultMessage: "Add channel"})}
                        on_click={() => {
                            set_adding(true);
                        }}
                    />
                </Show>
            </SettingsListHeader>
            <FailureBanner message={failure()} />
            <SettingsTable
                label={$t({defaultMessage: "Default channels"})}
                columns={columns()}
                rich_rows
                has_rows={rows().length > 0}
                empty_message={
                    default_channels().length > 0
                        ? $t({defaultMessage: "No default channels match your current filter."})
                        : $t({defaultMessage: "There are no default channels."})
                }
            >
                <For each={rows()}>
                    {(channel) => {
                        const name_id = createUniqueId();
                        return (
                            <tr
                                class="settings-table-row default-channel-row"
                                data-stream-id={channel.stream_id}
                            >
                                <RichRowCell
                                    sign={
                                        <ChannelTile
                                            channel={channel}
                                            class="rich-row-sign default-channel-tile"
                                        />
                                    }
                                    name_id={name_id}
                                    name={<span dir="auto">{channel.name}</span>}
                                    detail={
                                        channel.rendered_description === "" ? undefined : (
                                            <RenderedText
                                                class="default-channel-description"
                                                html={channel.rendered_description}
                                            />
                                        )
                                    }
                                />
                                <Show when={is_admin()}>
                                    <td class="settings-table-cell settings-table-actions-cell">
                                        <div class="settings-table-actions">
                                            <SettingsIconButton
                                                label={$t({defaultMessage: "Remove from default"})}
                                                subject_id={name_id}
                                                icon={CloseIcon}
                                                intent="danger"
                                                class="default-channel-remove-button"
                                                busy={removing() === channel.stream_id}
                                                on_click={() => {
                                                    void remove(channel);
                                                }}
                                            />
                                        </div>
                                    </td>
                                </Show>
                            </tr>
                        );
                    }}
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
