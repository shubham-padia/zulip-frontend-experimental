// The user's own settings for a channel, as "Personal" in zulip/zulip's
// web/templates/stream_settings/stream_settings.hbs and
// stream_edit.ts's stream_settings (Apache-2.0): what the channel
// notifies them of, which follows their settings for all channels until
// changed here, whether it is pinned, and its color.

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal} from "solid-js";

import type {SubscriptionProperty} from "../api/channels.ts";
import {$t} from "../i18n.ts";
import {ChevronDownIcon} from "../icons.tsx";
import {SegmentedChoice} from "../layout/segmented_choice.tsx";
import {Popover} from "../popovers/popover.tsx";
import {SaveStatusIndicator, create_save_status} from "../settings/save_status.tsx";
import {
    SettingsButton,
    SettingsCheckbox,
    SettingsField,
    SettingsSubsection,
} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {
    generalize_stream_notification_setting,
    receives_notifications,
    stream_specific_notification_settings,
} from "../state/channel_notifications.ts";
import type {Channel} from "../state/types.ts";

import {ChannelColorTiles} from "./channel_color_tiles.tsx";
import type {MessageNotificationSetting, NotifyLevel} from "./channel_notify_level.ts";
import {
    channel_notify_level,
    message_notification_settings,
    notify_level_changes,
} from "./channel_notify_level.ts";
import {push_notifications_disabled} from "./channel_settings_data.ts";

function way_label(setting: MessageNotificationSetting): string {
    switch (setting) {
        case "desktop_notifications":
            return $t({defaultMessage: "Visual desktop notifications"});
        case "audible_notifications":
            return $t({defaultMessage: "Audible desktop notifications"});
        case "push_notifications":
            return $t({defaultMessage: "Mobile notifications"});
    }
    return $t({defaultMessage: "Email notifications"});
}

function ChannelColorButton(props: {
    channel: Channel;
    on_change: (color: string) => void;
}): JSX.Element {
    const [anchor, set_anchor] = createSignal<HTMLElement>();
    return (
        <>
            <button
                type="button"
                class="channel-color-button"
                aria-label={$t({defaultMessage: "Change color"})}
                aria-haspopup="dialog"
                aria-expanded={anchor() === undefined ? "false" : "true"}
                onClick={(event) => {
                    const button = event.currentTarget;
                    set_anchor((current) => (current === undefined ? button : undefined));
                }}
            >
                <span
                    class="channel-color-button-sample"
                    style={{"--color-swatch": props.channel.color}}
                />
                <ChevronDownIcon class="channel-color-button-icon" />
            </button>
            <Show when={anchor()}>
                {(button) => (
                    <Popover
                        anchor={button()}
                        placement="bottom-end"
                        label={$t({defaultMessage: "Channel color"})}
                        role="dialog"
                        class="channel-color-popover"
                        on_close={() => {
                            set_anchor(undefined);
                        }}
                    >
                        <ChannelColorTiles
                            channel={props.channel}
                            color={props.channel.color}
                            on_change={props.on_change}
                        />
                        <label class="channel-settings-custom-color">
                            <input
                                type="color"
                                class="channel-settings-custom-color-input"
                                value={props.channel.color}
                                onChange={(event) => {
                                    props.on_change(event.currentTarget.value);
                                }}
                            />
                            {$t({defaultMessage: "Custom color"})}
                        </label>
                    </Popover>
                )}
            </Show>
        </>
    );
}

export function ChannelForYou(props: {channel: Channel}): JSX.Element {
    const {state, actions} = use_app();
    const status = create_save_status();
    const level = (): NotifyLevel => channel_notify_level(state, props.channel);

    function save(changes: readonly SubscriptionProperty[]): void {
        void status.run(async () =>
            actions.set_subscription_properties(props.channel.stream_id, changes),
        );
    }

    // As the web app's do_reset_stream_notifications: unmuted, and
    // each setting set to the user's global one.
    const default_changes = (): SubscriptionProperty[] => [
        {property: "is_muted", value: false},
        ...stream_specific_notification_settings.map((property) => ({
            property,
            value: state.user_settings[generalize_stream_notification_setting[property]],
        })),
    ];
    const is_default = (): boolean =>
        !props.channel.is_muted &&
        stream_specific_notification_settings.every(
            (setting) =>
                receives_notifications(props.channel.stream_id, setting, state) ===
                state.user_settings[generalize_stream_notification_setting[setting]],
        );
    const is_disabled = (setting: MessageNotificationSetting): boolean =>
        setting === "push_notifications" && push_notifications_disabled(state);

    return (
        <SettingsSubsection
            class="channel-for-you"
            title={$t({defaultMessage: "For you"})}
            help_url="/help/channel-notifications"
            status={<SaveStatusIndicator status={status.status()} />}
        >
            <div class="channel-notify-level">
                <span class="settings-field-label" aria-hidden="true">
                    {$t({defaultMessage: "Notify me about"})}
                </span>
                <SegmentedChoice
                    label={$t({defaultMessage: "Notify me about"})}
                    class="channel-notify-choices"
                    value={level()}
                    choices={[
                        {value: "every_message", label: $t({defaultMessage: "Every message"})},
                        {value: "mentions", label: $t({defaultMessage: "Mentions"})},
                        {value: "muted", label: $t({defaultMessage: "Muted"})},
                    ]}
                    on_change={(value) => {
                        save(notify_level_changes(state, props.channel, value));
                    }}
                />
                <Show when={level() === "muted"}>
                    <p class="channel-notify-hint">
                        {$t({
                            defaultMessage:
                                "Topics that you unmute in this channel still notify you as chosen here.",
                        })}
                    </p>
                </Show>
            </div>
            <Show when={level() !== "mentions"}>
                <For each={message_notification_settings}>
                    {(setting) => (
                        <SettingsCheckbox
                            saves_at_once
                            class="channel-notify-way"
                            label={way_label(setting)}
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
                                save([{property: setting, value: checked}]);
                            }}
                        />
                    )}
                </For>
            </Show>
            <SettingsCheckbox
                saves_at_once
                label={$t({defaultMessage: "Notifications for @all/@everyone mentions"})}
                checked={receives_notifications(
                    props.channel.stream_id,
                    "wildcard_mentions_notify",
                    state,
                )}
                on_change={(checked) => {
                    save([{property: "wildcard_mentions_notify", value: checked}]);
                }}
            />
            <Show when={!is_default()}>
                <div class="channel-settings-reset-row">
                    <SettingsButton
                        variant="neutral"
                        size="compact"
                        on_click={() => {
                            save(default_changes());
                        }}
                    >
                        {$t({defaultMessage: "Reset to default notifications"})}
                    </SettingsButton>
                </div>
            </Show>
            <SettingsCheckbox
                saves_at_once
                label={$t({defaultMessage: "Pin channel to top of left sidebar"})}
                checked={props.channel.pin_to_top}
                on_change={(checked) => {
                    save([{property: "pin_to_top", value: checked}]);
                }}
            />
            <SettingsField
                class="channel-color-field"
                label={$t({defaultMessage: "Channel color"})}
            >
                <ChannelColorButton
                    channel={props.channel}
                    on_change={(color) => {
                        save([{property: "color", value: color}]);
                    }}
                />
            </SettingsField>
        </SettingsSubsection>
    );
}
