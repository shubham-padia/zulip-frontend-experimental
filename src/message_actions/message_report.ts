// Who may report a message, and why, as zulip/zulip's
// popover_menus_data.ts and message_report.ts (Apache-2.0): anyone
// may report any message they can see, once the organization has a
// moderation request channel for the reports.

import * as z from "zod/mini";

import {$t} from "../i18n.ts";
import {read_setting} from "../settings/settings_data.ts";
import type {AppState} from "../state/types.ts";

// From feature level 382, POST /messages/{message_id}/report.
const report_message_feature_level = 382;

// The server disables moderation requests with -1.
const disabled_channel_id = -1;

export type ReportType = {key: string; name: string};

const report_types_schema = z.array(z.object({key: z.string(), name: z.string()}));

export function can_report_messages(state: AppState): boolean {
    const channel_id = read_setting(
        state.settings_data,
        "realm_moderation_request_channel_id",
        z.nullable(z.number()),
    );
    return (
        state.realm.zulip_feature_level >= report_message_feature_level &&
        channel_id !== undefined &&
        channel_id !== null &&
        channel_id !== disabled_channel_id
    );
}

// The server's reasons, or, before it sent them, the ones it took.
export function report_types(state: AppState): ReportType[] {
    return (
        read_setting(state.settings_data, "server_report_message_types", report_types_schema) ?? [
            {key: "spam", name: $t({defaultMessage: "Spam"})},
            {key: "harassment", name: $t({defaultMessage: "Harassment"})},
            {key: "inappropriate", name: $t({defaultMessage: "Inappropriate content"})},
            {key: "norms", name: $t({defaultMessage: "Violates community norms"})},
            {key: "other", name: $t({defaultMessage: "Other reason"})},
        ]
    );
}

// The server requires a description for "Other reason".
export function report_needs_description(report_type: string, description: string): boolean {
    return report_type === "other" && description.trim() === "";
}
