// What Zulip notifies about and how: the table at the top of the
// notifications form.

import "../settings_table.css";
import "./notifications_form.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal, createUniqueId} from "solid-js";
import * as z from "zod/mini";

import {HelpLink} from "../../controls/help_link.tsx";
import {$t} from "../../i18n.ts";
import {HelpIcon} from "../../icons.tsx";
import {$t_jsx} from "../../t_jsx.tsx";
import {create_settings_binding} from "../controls/settings_binding.tsx";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsSubsection} from "../settings_controls.tsx";
import type {NotificationColumn, SettingsSource} from "../user_settings_fields.ts";
import {
    disables_all_pm_mention_notifications,
    followed_topic_notification_settings,
    notification_columns,
    notification_rows,
    pm_mention_notification_settings,
    stream_notification_settings,
} from "../user_settings_fields.ts";

import {ChannelNotificationRows} from "./channel_notification_rows.tsx";
import {TableCheckbox} from "./notification_table_checkbox.tsx";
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

function column_label(column: NotificationColumn): string {
    switch (column) {
        case "visual":
            return $t({defaultMessage: "Visual"});
        case "audio":
            return $t({defaultMessage: "Audible"});
        case "mobile":
            return $t({defaultMessage: "Mobile"});
        case "email":
            return $t({defaultMessage: "Email"});
        default:
            return "@all";
    }
}

export function NotificationTriggersSubsection(props: {source: SettingsSource}): JSX.Element {
    const binding = create_settings_binding(props.source, "triggers");
    const push_enabled = use_realm_setting("realm_push_notifications_enabled", z.boolean(), false);
    const confirmation = create_confirmation();
    const id = createUniqueId();
    const column_id = (column: NotificationColumn): string => `${id}-${column}`;
    const is_on = (name: string): boolean => binding.value(name, z.boolean(), false);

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
        >
            <div class="notification-table-wrapper">
                <table class="notification-table">
                    <thead>
                        <tr>
                            <td rowspan="2" class="notification-table-label-header" />
                            <th colspan="2" id={`${id}-desktop`}>
                                {$t({defaultMessage: "Desktop"})}
                            </th>
                            <th rowspan="2" id={column_id("mobile")}>
                                <span class="notification-table-header">
                                    <span
                                        class={{
                                            "notification-table-header-disabled": !push_enabled(),
                                        }}
                                        data-tooltip={
                                            push_enabled()
                                                ? undefined
                                                : $t({
                                                      defaultMessage:
                                                          "Mobile push notifications are not enabled on this server.",
                                                  })
                                        }
                                    >
                                        {column_label("mobile")}
                                    </span>
                                    <HelpLink url={MOBILE_HELP_URL} />
                                </span>
                            </th>
                            <th rowspan="2" id={column_id("email")}>
                                {column_label("email")}
                            </th>
                            <th rowspan="2" id={column_id("all_mentions")}>
                                <span class="notification-table-header">
                                    {column_label("all_mentions")}
                                    <span
                                        class="notification-table-info"
                                        data-tooltip={$t({
                                            defaultMessage:
                                                "Whether wildcard mentions like @all are treated as mentions for the purpose of notifications.",
                                        })}
                                    >
                                        <HelpIcon class="settings-help-icon" />
                                    </span>
                                </span>
                            </th>
                        </tr>
                        <tr>
                            <th id={column_id("visual")}>{column_label("visual")}</th>
                            <th id={column_id("audio")}>{column_label("audio")}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <For each={notification_rows}>
                            {(row) => (
                                <tr class="notification-table-row">
                                    <td id={`${id}-${row.key}`} class="notification-table-label">
                                        <span class="notification-table-label-text">
                                            {row.label()}
                                            <Show when={row.help_url}>
                                                {(url) => <HelpLink url={url()} />}
                                            </Show>
                                        </span>
                                    </td>
                                    <For
                                        each={notification_columns.map((column, index) => ({
                                            column,
                                            setting: row.settings[index],
                                        }))}
                                    >
                                        {({column, setting}) => (
                                            <td class="notification-table-cell">
                                                <TableCheckbox
                                                    labelled_by={`${id}-${row.key} ${column_id(column)}`}
                                                    checked={
                                                        setting !== undefined && is_on(setting)
                                                    }
                                                    disabled={
                                                        setting === undefined ||
                                                        binding.read_only() ||
                                                        (column === "mobile" && !push_enabled())
                                                    }
                                                    on_change={async (checked) => {
                                                        if (setting === undefined) {
                                                            return false;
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
                                                        return await binding.set(setting, checked);
                                                    }}
                                                />
                                            </td>
                                        )}
                                    </For>
                                </tr>
                            )}
                        </For>
                    </tbody>
                    <Show when={binding.source === "user"}>
                        <ChannelNotificationRows binding={binding} column_id={column_id} />
                    </Show>
                </table>
            </div>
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
