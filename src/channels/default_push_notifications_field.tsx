// Whether new subscribers of a channel get mobile notifications for
// all of its messages, in the channel's settings and when creating it,
// as in zulip/zulip's stream_settings.hbs and channel_permissions.hbs
// (Apache-2.0). Only the organization's administrators choose it.

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {SettingsCheckbox} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {is_organization_admin} from "../state/permissions.ts";

import {push_notifications_disabled} from "./channel_settings_data.ts";

export function DefaultPushNotificationsField(props: {
    checked: boolean;
    on_change: (checked: boolean) => void;
}): JSX.Element {
    const {state} = use_app();
    return (
        <SettingsCheckbox
            label={$t({defaultMessage: "Mobile push notifications enabled by default"})}
            checked={props.checked}
            disabled={push_notifications_disabled(state) || !is_organization_admin(state)}
            disabled_reason={
                push_notifications_disabled(state)
                    ? $t({
                          defaultMessage:
                              "Mobile push notifications are not enabled on this server.",
                      })
                    : $t({
                          defaultMessage: "Only organization administrators can edit this setting.",
                      })
            }
            on_change={props.on_change}
        />
    );
}
