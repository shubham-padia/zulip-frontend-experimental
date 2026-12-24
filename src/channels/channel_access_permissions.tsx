// Who may see a channel and its messages, among its permissions.

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";
import * as z from "zod/mini";

import {$t} from "../i18n.ts";
import type {PendingChanges} from "../settings/pending_changes.tsx";
import {
    SettingsBanner,
    SettingsButton,
    SettingsCheckbox,
    SettingsField,
    SettingsSelect,
    SettingsSubsection,
} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {is_subscribed_channel} from "../state/channel_info.ts";
import {is_organization_admin} from "../state/permissions.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";

import {shown_history, shown_privacy} from "./channel_permission_values.ts";
import type {ChannelPrivacy} from "./channel_permissions.ts";
import {
    can_change_permissions_requiring_content_access,
    can_change_permissions_requiring_metadata_access,
} from "./channel_permissions.ts";
import {history_needs_topics_reason} from "./channel_setting_fields.tsx";
import {
    channel_privacy,
    channel_privacy_options,
    privacy_request_data,
} from "./channel_settings_data.ts";

// What saving sends for the settings here.
export function access_params(
    state: Pick<AppState, "realm">,
    changes: Record<string, unknown>,
    channel: ChannelInfo,
    pending: PendingChanges,
): Record<string, unknown> {
    const privacy = shown_privacy(channel, pending);
    const params: Record<string, unknown> = {};
    if (
        Object.hasOwn(changes, "privacy") ||
        Object.hasOwn(changes, "history_public_to_subscribers")
    ) {
        Object.assign(params, privacy_request_data(privacy, shown_history(channel, pending)));
    }
    // A private channel cannot be a default one.
    if (privacy === "private") {
        if (state.realm.realm_default_streams.includes(channel.stream_id)) {
            params["is_default_stream"] = false;
        }
    } else if (Object.hasOwn(changes, "is_default_stream")) {
        params["is_default_stream"] = changes["is_default_stream"];
    }
    return params;
}

export function ChannelAccessPermissions(props: {
    channel: ChannelInfo;
    pending: PendingChanges;
    // Whether only some may start topics, which needs the history of a
    // private channel to be shared.
    are_topics_restricted: boolean;
}): JSX.Element {
    const {state, actions} = use_app();
    const may_edit = (): boolean =>
        can_change_permissions_requiring_metadata_access(state, props.channel);
    const may_edit_content = (): boolean =>
        can_change_permissions_requiring_content_access(state, props.channel);
    const server_privacy = (): ChannelPrivacy => channel_privacy(props.channel);
    const privacy = (): ChannelPrivacy => shown_privacy(props.channel, props.pending);
    const is_private = (): boolean => privacy() === "private";
    const history = (): boolean => shown_history(props.channel, props.pending);
    const history_needs_topics_permission = (): boolean =>
        is_private() && props.are_topics_restricted;
    const history_disabled = (): boolean =>
        !may_edit_content() || !is_private() || history_needs_topics_permission();
    const server_default = (): boolean =>
        state.realm.realm_default_streams.includes(props.channel.stream_id);
    const is_default = (): boolean =>
        !is_private() && props.pending.value("is_default_stream", server_default, z.boolean());
    const privacy_options = createMemo(() =>
        channel_privacy_options(state, props.channel).map((value) => ({
            value,
            label: privacy_label(value),
        })),
    );
    const losing_access = (): boolean =>
        !props.channel.invite_only && is_private() && !is_subscribed_channel(props.channel);

    async function subscribe(): Promise<void> {
        try {
            await actions.subscribe_to_channel(props.channel.stream_id);
        } catch {
            // The banner stays, and the user may try again.
        }
    }

    return (
        <SettingsSubsection>
            <Show when={losing_access()}>
                <SettingsBanner variant="warning">
                    <p>
                        {$t({
                            defaultMessage:
                                "You will lose access to content in this channel if you make it private. To keep access, subscribe or grant yourself permission to do so under Advanced configurations.",
                        })}
                    </p>
                    <SettingsButton
                        variant="quiet"
                        size="compact"
                        on_click={() => {
                            void subscribe();
                        }}
                    >
                        {$t({defaultMessage: "Subscribe"})}
                    </SettingsButton>
                </SettingsBanner>
            </Show>
            <SettingsField
                label={$t({defaultMessage: "Who can access this channel"})}
                for_id="id_channel_privacy"
                description={privacy_description(privacy())}
                help_url="/help/channel-permissions"
            >
                <SettingsSelect
                    id="id_channel_privacy"
                    value={privacy()}
                    options={privacy_options()}
                    disabled={!may_edit_content()}
                    on_change={(value) => {
                        props.pending.set("privacy", value, server_privacy());
                    }}
                />
            </SettingsField>
            <SettingsCheckbox
                label={$t({
                    defaultMessage: "Subscribers can view messages sent before they joined",
                })}
                help_url="/help/channel-permissions#private-channels"
                checked={history()}
                disabled={history_disabled()}
                disabled_reason={
                    history_needs_topics_permission() ? history_needs_topics_reason() : undefined
                }
                on_change={(checked) => {
                    props.pending.set(
                        "history_public_to_subscribers",
                        checked,
                        props.channel.history_public_to_subscribers,
                    );
                }}
            />
            <SettingsCheckbox
                label={$t({defaultMessage: "Default channel for new users"})}
                help_url="/help/set-default-channels-for-new-users"
                checked={is_default()}
                disabled={!may_edit() || !is_organization_admin(state) || is_private()}
                disabled_reason={
                    is_private()
                        ? $t({
                              defaultMessage:
                                  "Private channels cannot be default channels for new users.",
                          })
                        : undefined
                }
                on_change={(checked) => {
                    props.pending.set("is_default_stream", checked, server_default());
                }}
            />
        </SettingsSubsection>
    );
}

function privacy_label(privacy: ChannelPrivacy): string {
    switch (privacy) {
        case "web_public":
            return $t({defaultMessage: "Web-public"});
        case "public":
            return $t({defaultMessage: "Public"});
    }
    return $t({defaultMessage: "Private"});
}

function privacy_description(privacy: ChannelPrivacy): string {
    switch (privacy) {
        case "web_public":
            return $t({defaultMessage: "Anyone on the internet can view"});
        case "public":
            return $t({defaultMessage: "Everyone except guests can view and join"});
    }
    return $t({defaultMessage: "Requires permission to view and join"});
}
