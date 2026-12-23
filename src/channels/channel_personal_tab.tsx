// The "Personal" tab of a channel's settings, as zulip/zulip's
// web/templates/stream_settings/stream_settings.hbs and
// stream_edit.ts's stream_settings (Apache-2.0): whether the channel
// is pinned, its color, whether it is muted, and the notifications
// the user gets for it, which follow their global settings until
// changed here.

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

import type {SubscriptionProperty} from "../api/channels.ts";
import {update_subscription_properties} from "../api/channels.ts";
import {$t} from "../i18n.ts";
import {channel_color_palette} from "../popovers/channel_popover.tsx";
import {SaveStatusIndicator, create_save_status} from "../settings/save_status.tsx";
import {
    SettingsButton,
    SettingsCheckbox,
    SettingsField,
    SettingsSubsection,
} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import type {ChannelNotificationSetting} from "../state/channel_notifications.ts";
import {
    generalize_stream_notification_setting,
    receives_notifications,
    stream_specific_notification_settings,
} from "../state/channel_notifications.ts";
import type {Channel} from "../state/types.ts";

import {push_notifications_disabled} from "./channel_settings_data.ts";

function notification_label(setting: ChannelNotificationSetting): string {
    switch (setting) {
        case "desktop_notifications":
            return $t({defaultMessage: "Visual desktop notifications"});
        case "audible_notifications":
            return $t({defaultMessage: "Audible desktop notifications"});
        case "push_notifications":
            return $t({defaultMessage: "Mobile notifications"});
        case "email_notifications":
            return $t({defaultMessage: "Email notifications"});
    }
    return $t({defaultMessage: "Notifications for @all/@everyone mentions"});
}

export function ChannelPersonalTab(props: {channel: Channel}): JSX.Element {
    const {state, actions, account} = use_app();
    const personal_status = create_save_status();
    const notification_status = create_save_status();

    function set_personal(change: SubscriptionProperty): void {
        void personal_status.run(async () =>
            actions.set_subscription_property(props.channel.stream_id, change),
        );
    }

    function set_notification(change: SubscriptionProperty): void {
        void notification_status.run(async () =>
            actions.set_subscription_property(props.channel.stream_id, change),
        );
    }

    // As the web app's do_reset_stream_notifications: unmuted, and
    // each setting set to the user's global one.
    function reset_notifications(): void {
        void notification_status.run(async () =>
            update_subscription_properties(account, [
                {stream_id: props.channel.stream_id, property: "is_muted", value: false},
                ...stream_specific_notification_settings.map((property) => ({
                    stream_id: props.channel.stream_id,
                    property,
                    value: state.user_settings[generalize_stream_notification_setting[property]],
                })),
            ]),
        );
    }

    const is_disabled = (setting: ChannelNotificationSetting): boolean =>
        setting === "push_notifications" && push_notifications_disabled(state);

    return (
        <>
            <SettingsSubsection
                title={$t({defaultMessage: "Personal settings"})}
                status={<SaveStatusIndicator status={personal_status.status()} />}
            >
                <SettingsCheckbox
                    saves_at_once
                    label={$t({defaultMessage: "Pin channel to top of left sidebar"})}
                    checked={props.channel.pin_to_top}
                    on_change={(checked) => {
                        set_personal({property: "pin_to_top", value: checked});
                    }}
                />
                <SettingsField label={$t({defaultMessage: "Channel color"})}>
                    <div
                        class="channel-settings-color-swatches"
                        role="radiogroup"
                        aria-label={$t({defaultMessage: "Channel color"})}
                    >
                        <For each={channel_color_palette.flat()}>
                            {(color) => (
                                <button
                                    type="button"
                                    class="channel-settings-color-swatch"
                                    role="radio"
                                    aria-checked={
                                        props.channel.color.toLowerCase() === color
                                            ? "true"
                                            : "false"
                                    }
                                    aria-label={color}
                                    data-tooltip={color}
                                    style={{"--color-swatch": color}}
                                    onClick={() => {
                                        set_personal({property: "color", value: color});
                                    }}
                                />
                            )}
                        </For>
                        <label class="channel-settings-custom-color">
                            <input
                                type="color"
                                class="channel-settings-custom-color-input"
                                value={props.channel.color}
                                onChange={(event) => {
                                    set_personal({
                                        property: "color",
                                        value: event.currentTarget.value,
                                    });
                                }}
                            />
                            {$t({defaultMessage: "Custom color"})}
                        </label>
                    </div>
                </SettingsField>
            </SettingsSubsection>
            <SettingsSubsection
                title={$t({defaultMessage: "Notification settings"})}
                help_url="/help/channel-notifications"
                status={<SaveStatusIndicator status={notification_status.status()} />}
            >
                <div class="channel-settings-reset-row">
                    <SettingsButton variant="neutral" size="compact" on_click={reset_notifications}>
                        {$t({defaultMessage: "Reset to default notifications"})}
                    </SettingsButton>
                </div>
                <SettingsCheckbox
                    saves_at_once
                    label={$t({defaultMessage: "Mute channel"})}
                    help_url="/help/mute-a-channel"
                    checked={props.channel.is_muted}
                    on_change={(checked) => {
                        set_notification({property: "is_muted", value: checked});
                    }}
                />
                <For each={stream_specific_notification_settings}>
                    {(setting) => (
                        <SettingsCheckbox
                            saves_at_once
                            label={notification_label(setting)}
                            {...(setting === "push_notifications" && {
                                help_url:
                                    "/help/mobile-notifications#enabling-push-notifications-for-self-hosted-servers",
                            })}
                            {...(is_disabled(setting) && {
                                description: $t({
                                    defaultMessage:
                                        "Mobile push notifications are not enabled on this server.",
                                }),
                            })}
                            checked={
                                !is_disabled(setting) &&
                                receives_notifications(props.channel.stream_id, setting, state)
                            }
                            disabled={is_disabled(setting)}
                            on_change={(checked) => {
                                set_notification({property: setting, value: checked});
                            }}
                        />
                    )}
                </For>
            </SettingsSubsection>
        </>
    );
}
