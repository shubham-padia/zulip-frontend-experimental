// Who may administer a channel, and how long it keeps messages, among
// its permissions.

import type {JSX} from "@solidjs/web";
import * as z from "zod/mini";

import {update_channel} from "../api/channels.ts";
import {$t} from "../i18n.ts";
import {create_picker_texts} from "../settings/controls/picker_texts.ts";
import {SaveDiscardButtons, create_pending_changes} from "../settings/pending_changes.tsx";
import {SettingsSubsection} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import type {ChannelInfo} from "../state/types.ts";

import {ChannelGroupField} from "./channel_group_field.tsx";
import {group_setting_params} from "./channel_group_setting_params.ts";
import {can_change_permissions_requiring_metadata_access} from "./channel_permissions.ts";
import {AdministratorsTip, MessageRetentionField} from "./channel_setting_fields.tsx";
import type {RetentionChoice} from "./channel_settings_data.ts";
import {
    can_set_message_retention,
    retention_choice,
    retention_choice_schema,
    retention_request_value,
} from "./channel_settings_data.ts";

export function ChannelAdministrativePermissions(props: {channel: ChannelInfo}): JSX.Element {
    const {state, account} = use_app();
    const administrative = create_pending_changes("administrative");
    const texts = create_picker_texts();
    const may_edit = (): boolean =>
        can_change_permissions_requiring_metadata_access(state, props.channel);
    const server_retention = (): RetentionChoice =>
        retention_choice(props.channel.message_retention_days);
    const retention = (): RetentionChoice =>
        administrative.value("retention_choice", server_retention, retention_choice_schema);
    const server_custom_days = (): string =>
        props.channel.message_retention_days !== null && props.channel.message_retention_days > 0
            ? String(props.channel.message_retention_days)
            : "";
    const custom_days = (): string =>
        administrative.value("retention_days", server_custom_days, z.string());
    async function save_administrative(changes: Record<string, unknown>): Promise<void> {
        const params: Record<string, unknown> = group_setting_params(changes, props.channel);
        if (
            Object.hasOwn(changes, "retention_choice") ||
            Object.hasOwn(changes, "retention_days")
        ) {
            const value = retention_request_value(retention(), custom_days());
            if (value === undefined) {
                throw new Error("Invalid retention period");
            }
            params["message_retention_days"] = value;
        }
        await update_channel(account, props.channel.stream_id, params);
    }

    return (
        <SettingsSubsection
            title={$t({defaultMessage: "Administrative permissions"})}
            status={
                <SaveDiscardButtons
                    pending={administrative}
                    save_disabled={texts.any()}
                    on_save={save_administrative}
                />
            }
        >
            <AdministratorsTip />
            <ChannelGroupField
                channel={props.channel}
                pending={administrative}
                texts={texts}
                name="can_administer_channel_group"
                label={$t({defaultMessage: "Who can administer this channel"})}
                help_url="/help/configure-who-can-administer-a-channel"
            />
            <MessageRetentionField
                id="id_message_retention_days"
                choice={retention()}
                custom_days={custom_days()}
                disabled={!may_edit() || !can_set_message_retention(state)}
                on_choice_change={(choice) => {
                    administrative.set("retention_choice", choice, server_retention());
                }}
                on_custom_days_change={(days) => {
                    administrative.set("retention_days", days, server_custom_days());
                }}
            />
        </SettingsSubsection>
    );
}
