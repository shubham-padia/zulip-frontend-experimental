// The "Permissions" tab of a channel's settings, as zulip/zulip's
// web/templates/stream_settings/channel_permissions.hbs with
// stream_edit.ts and stream_ui_updates.ts (Apache-2.0): who may
// access, post to, moderate and administer the channel. Each
// subsection saves its changes together, with one PATCH
// /streams/{id}.

import type {JSX} from "@solidjs/web";

import {create_pending_changes} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import type {ChannelInfo} from "../state/types.ts";

import {ChannelAdminOnlyTip} from "./channel_admin_only_tip.tsx";
import {ChannelAdministrativePermissions} from "./channel_administrative_permissions.tsx";
import {ChannelMessagingPermissions} from "./channel_messaging_permissions.tsx";
import {ChannelModerationPermissions} from "./channel_moderation_permissions.tsx";
import {are_topics_restricted, is_history_protected} from "./channel_permission_values.ts";
import {ChannelSubscriptionPermissions} from "./channel_subscription_permissions.tsx";

export function ChannelPermissionsTab(props: {channel: ChannelInfo}): JSX.Element {
    const {state} = use_app();
    // Kept here, since each of these sections depends on the other's
    // unsaved changes.
    const subscription = create_pending_changes("subscription");
    const messaging = create_pending_changes("messaging");
    return (
        <>
            <ChannelAdminOnlyTip channel={props.channel} />
            <ChannelSubscriptionPermissions
                channel={props.channel}
                pending={subscription}
                are_topics_restricted={are_topics_restricted(state, props.channel, messaging)}
            />
            <ChannelMessagingPermissions
                channel={props.channel}
                pending={messaging}
                is_history_protected={is_history_protected(props.channel, subscription)}
            />
            <ChannelModerationPermissions channel={props.channel} />
            <ChannelAdministrativePermissions channel={props.channel} />
        </>
    );
}
