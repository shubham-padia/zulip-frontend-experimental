// What Zulip notifies about and how: the table at the top of the
// notifications form.

import "../settings_table.css";
import "./notifications_form.css";

import type {JSX} from "@solidjs/web";
import {
    For,
    Match,
    Show,
    Switch,
    createEffect,
    createMemo,
    createSignal,
    createUniqueId,
    flush,
} from "solid-js";
import * as z from "zod/mini";

import {HelpLink} from "../../controls/help_link.tsx";
import {$t} from "../../i18n.ts";
import {AtSignIcon, MailIcon, MonitorIcon, SmartphoneIcon, VolumeIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import {differs_from_all_channels} from "../../state/channel_notifications.ts";
import type {Channel} from "../../state/types.ts";
import {$t_jsx} from "../../t_jsx.tsx";
import {create_settings_binding} from "../controls/settings_binding.tsx";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsBanner, SettingsCheckbox, SettingsSubsection} from "../settings_controls.tsx";
import type {NotificationColumn, SettingsSource} from "../user_settings_fields.ts";
import {
    disables_all_pm_mention_notifications,
    followed_topic_notification_settings,
    notification_columns,
    notification_rows,
    pm_mention_notification_settings,
    stream_notification_settings,
    wildcard_mention_settings,
} from "../user_settings_fields.ts";

import {
    ChannelNotificationRows,
    CustomizeChannelButton,
    channel_row_id,
    channels_with_row,
} from "./channel_notification_rows.tsx";
import {NotificationTableCell, push_unavailable_text} from "./notification_table_cell.tsx";
import {use_realm_setting} from "./realm_section_shared.tsx";

export const MOBILE_HELP_URL =
    "/help/mobile-notifications#enabling-push-notifications-for-self-hosted-servers";

// Asks before an action, with a SettingsDialog; resolves to whether
// the user confirmed.
function create_confirmation(): {
    ask: () => Promise<boolean>;
    pending: () => ((confirmed: boolean) => void) | undefined;
} {
    const [pending, set_pending] = createSignal<((confirmed: boolean) => void) | undefined>(
        undefined,
    );
    return {
        ask: async () =>
            await new Promise<boolean>((resolve) => {
                set_pending(() => (confirmed: boolean) => {
                    set_pending(undefined);
                    resolve(confirmed);
                });
            }),
        pending,
    };
}

function ColumnHeader(props: {column: NotificationColumn}): JSX.Element {
    return (
        <span class="notification-table-header">
            <Switch>
                <Match when={props.column === "visual"}>
                    <MonitorIcon class="notification-table-header-icon" />
                    {$t({defaultMessage: "Desktop"})}
                </Match>
                <Match when={props.column === "audio"}>
                    <VolumeIcon class="notification-table-header-icon" />
                    {$t({defaultMessage: "Sound"})}
                </Match>
                <Match when={props.column === "mobile"}>
                    <SmartphoneIcon class="notification-table-header-icon" />
                    {$t({defaultMessage: "Mobile"})}
                </Match>
                <Match when={props.column === "email"}>
                    <MailIcon class="notification-table-header-icon" />
                    {$t({defaultMessage: "Email"})}
                </Match>
                <Match when={props.column === "all_mentions"}>
                    <span
                        class="notification-table-info"
                        data-tooltip={$t({
                            defaultMessage:
                                "Whether wildcard mentions like @all are treated as mentions for the purpose of notifications.",
                        })}
                    >
                        <AtSignIcon class="notification-table-header-icon" />
                    </span>
                    {"@all"}
                </Match>
            </Switch>
        </span>
    );
}

export function NotificationTriggersSubsection(props: {source: SettingsSource}): JSX.Element {
    const {state} = use_app();
    const binding = create_settings_binding(props.source, "triggers");
    const push_enabled = use_realm_setting("realm_push_notifications_enabled", z.boolean(), false);
    const confirmation = create_confirmation();
    const id = createUniqueId();
    const column_id = (column: NotificationColumn): string => `${id}-${column}`;
    const is_on = (name: string): boolean => binding.value(name, z.boolean(), false);

    let table: HTMLTableElement | undefined;

    // The channels that the user gave a row since the page opened. They
    // keep it when their settings are like the others' again.
    const [chosen_channels, set_chosen_channels] = createSignal<ReadonlySet<number>>(new Set());
    const channels = createMemo((): Channel[] =>
        binding.source === "user" ? channels_with_row(state, chosen_channels()) : [],
    );

    // One switch says whether @all counts as a mention, unless the
    // answers differ or the user wants them to: then they are a column.
    const [all_mentions_chosen, set_all_mentions_chosen] = createSignal(false);
    const counts_all_mentions = (): boolean =>
        wildcard_mention_settings.every((setting) => is_on(setting));
    const has_all_mentions_column = createMemo(
        () =>
            all_mentions_chosen() ||
            counts_all_mentions() !== wildcard_mention_settings.some((setting) => is_on(setting)) ||
            channels().some((channel) =>
                differs_from_all_channels(channel, "wildcard_mentions_notify", state),
            ),
    );
    const columns = createMemo(() =>
        notification_columns.filter(
            (column) => column !== "all_mentions" || has_all_mentions_column(),
        ),
    );

    const focus_customize_button = (): void => {
        table
            ?.closest("section")
            ?.querySelector<HTMLElement>(":scope .notification-table-customize button")
            ?.focus({preventScroll: true});
    };
    // The switch for @all gives way to a column, and the row of a channel
    // goes with its last difference. One that had the focus passes it on.
    createEffect(
        () => ({has_column: has_all_mentions_column(), row_count: channels().length}),
        (now, before) => {
            if (before === undefined || document.activeElement !== document.body) {
                return;
            }
            if (now.has_column && !before.has_column) {
                table
                    ?.querySelector<HTMLElement>(
                        ":scope .notification-table-cell:last-child .notification-table-checkbox",
                    )
                    ?.focus({preventScroll: true});
            } else if (now.row_count < before.row_count) {
                focus_customize_button();
            }
        },
    );

    return (
        <SettingsSubsection
            title={$t({defaultMessage: "Notification triggers"})}
            status={
                <>
                    {binding.reset_button([
                        ...stream_notification_settings,
                        ...pm_mention_notification_settings,
                        ...followed_topic_notification_settings,
                    ])}
                    {binding.status()}
                </>
            }
            description={$t({
                defaultMessage: "Configure how Zulip notifies you about new messages.",
            })}
            plain
        >
            <Show when={!push_enabled()}>
                <SettingsBanner variant="info">
                    <div class="notifications-settings-banner">
                        <span class="notifications-settings-banner-text">
                            {push_unavailable_text()}
                        </span>
                        <a
                            class="text-link text-link-alone notifications-settings-banner-link"
                            href={MOBILE_HELP_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            {$t({defaultMessage: "Learn more"})}
                        </a>
                    </div>
                </SettingsBanner>
            </Show>
            <div class="settings-card">
                <div class="notification-table-wrapper">
                    <table
                        ref={(element) => {
                            table = element;
                        }}
                        class={[
                            "notification-table",
                            {"notification-table-wide": has_all_mentions_column()},
                        ]}
                    >
                        <thead>
                            <tr>
                                <td class="notification-table-label" />
                                <For each={columns()}>
                                    {(column) => (
                                        <th
                                            id={column_id(column)}
                                            class="notification-table-column"
                                            scope="col"
                                        >
                                            <ColumnHeader column={column} />
                                        </th>
                                    )}
                                </For>
                            </tr>
                        </thead>
                        <tbody>
                            <For each={notification_rows}>
                                {(row) => (
                                    <tr class="notification-table-row">
                                        <td class="notification-table-label">
                                            <span class="notification-table-label-text">
                                                <span id={`${id}-${row.key}`}>{row.label()}</span>
                                                <Show when={row.help_url}>
                                                    {(url) => <HelpLink url={url()} />}
                                                </Show>
                                            </span>
                                            <span class="notification-table-description">
                                                {row.description(props.source)}
                                            </span>
                                        </td>
                                        <For each={columns()}>
                                            {(column) => {
                                                const setting =
                                                    row.settings[
                                                        notification_columns.indexOf(column)
                                                    ];
                                                return (
                                                    <NotificationTableCell
                                                        labelled_by={`${id}-${row.key} ${column_id(column)}`}
                                                        checked={
                                                            setting !== undefined && is_on(setting)
                                                        }
                                                        disabled={binding.read_only()}
                                                        unavailable={
                                                            setting === undefined ||
                                                            (column === "mobile" &&
                                                                !push_enabled() &&
                                                                push_unavailable_text())
                                                        }
                                                        on_change={async (checked) => {
                                                            if (setting === undefined) {
                                                                return false;
                                                            }
                                                            if (column === "all_mentions") {
                                                                set_all_mentions_chosen(true);
                                                            }
                                                            if (
                                                                binding.source === "user" &&
                                                                disables_all_pm_mention_notifications(
                                                                    setting,
                                                                    checked,
                                                                    is_on,
                                                                    push_enabled(),
                                                                ) &&
                                                                !(await confirmation.ask())
                                                            ) {
                                                                return false;
                                                            }
                                                            return await binding.set(
                                                                setting,
                                                                checked,
                                                            );
                                                        }}
                                                    />
                                                );
                                            }}
                                        </For>
                                    </tr>
                                )}
                            </For>
                        </tbody>
                        <ChannelNotificationRows
                            binding={binding}
                            table_id={id}
                            columns={columns()}
                            column_id={column_id}
                            channels={channels()}
                            on_change_all_mentions={() => {
                                set_all_mentions_chosen(true);
                            }}
                            on_focus_lost={focus_customize_button}
                            on_remove={(channel) => {
                                set_chosen_channels(
                                    (chosen) =>
                                        new Set(
                                            [...chosen].filter(
                                                (stream_id) => stream_id !== channel.stream_id,
                                            ),
                                        ),
                                );
                            }}
                        />
                    </table>
                </div>
            </div>
            <Show when={!has_all_mentions_column()}>
                <div class="settings-card notification-all-mentions">
                    <SettingsCheckbox
                        label={$t({defaultMessage: "Messages to everyone (@all)"})}
                        checked={counts_all_mentions()}
                        disabled={binding.read_only()}
                        saves_at_once={binding.source === "user"}
                        description={
                            <>
                                {$t({defaultMessage: "Count as mentions."})}{" "}
                                <Show when={!binding.read_only()}>
                                    <button
                                        type="button"
                                        class="text-link text-link-alone notification-all-mentions-split"
                                        onClick={() => {
                                            set_all_mentions_chosen(true);
                                        }}
                                    >
                                        {$t({defaultMessage: "Set it for each kind"})}
                                    </button>
                                </Show>
                            </>
                        }
                        on_change={(checked) => {
                            void binding.set_several(
                                Object.fromEntries(
                                    wildcard_mention_settings.map((name) => [name, checked]),
                                ),
                            );
                        }}
                    />
                </div>
            </Show>
            <Show when={binding.source === "user"}>
                <CustomizeChannelButton
                    channels={channels()}
                    on_choose={(stream_id) => {
                        set_chosen_channels((chosen) => new Set([...chosen, stream_id]));
                        flush();
                        document
                            .querySelector<HTMLInputElement>(
                                `#${CSS.escape(channel_row_id(id, stream_id))} .notification-table-checkbox`,
                            )
                            ?.focus();
                    }}
                />
            </Show>
            <Show when={confirmation.pending()}>
                {(resolve) => (
                    <SettingsDialog
                        title={$t({defaultMessage: "Disable notifications?"})}
                        submit_label={$t({defaultMessage: "Confirm"})}
                        on_submit={async () => {
                            resolve()(true);
                            await Promise.resolve();
                        }}
                        on_close={() => {
                            resolve()(false);
                        }}
                    >
                        <p class="notifications-dialog-text">
                            {$t_jsx(
                                {
                                    defaultMessage:
                                        'You are about to disable all notifications for direct messages, @‑mentions and alerts, which may cause you to miss messages that require your timely attention. If you would like to temporarily disable all desktop notifications, consider <z-link>turning on "Do not disturb"</z-link> instead.',
                                },
                                {
                                    "z-link": (chunks) => (
                                        <a
                                            href="/help/do-not-disturb"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                        >
                                            {chunks}
                                        </a>
                                    ),
                                },
                            )}
                        </p>
                        <p class="notifications-dialog-text">
                            {$t({defaultMessage: "Are you sure you want to continue?"})}
                        </p>
                    </SettingsDialog>
                )}
            </Show>
        </SettingsSubsection>
    );
}
