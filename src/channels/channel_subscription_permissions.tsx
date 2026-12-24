// Who may see and subscribe to a channel, among its permissions.

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal} from "solid-js";
import * as z from "zod/mini";

import {update_channel} from "../api/channels.ts";
import {$t} from "../i18n.ts";
import {create_picker_texts} from "../settings/controls/picker_texts.ts";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import type {PendingChanges} from "../settings/pending_changes.tsx";
import {SaveDiscardButtons} from "../settings/pending_changes.tsx";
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
import type {ChannelInfo} from "../state/types.ts";

import {ChannelGroupField} from "./channel_group_field.tsx";
import {group_setting_params} from "./channel_group_setting_params.ts";
import {shown_history, shown_privacy} from "./channel_permission_values.ts";
import type {ChannelPrivacy} from "./channel_permissions.ts";
import {
    can_change_permissions_requiring_content_access,
    can_change_permissions_requiring_metadata_access,
} from "./channel_permissions.ts";
import {CanSubscribeLabel, history_needs_topics_reason} from "./channel_setting_fields.tsx";
import {
    channel_privacy,
    channel_privacy_options,
    privacy_request_data,
} from "./channel_settings_data.ts";

export function ChannelSubscriptionPermissions(props: {
    channel: ChannelInfo;
    pending: PendingChanges;
    // Whether only some may start topics, which needs the history of a
    // private channel to be shared.
    are_topics_restricted: boolean;
}): JSX.Element {
    const {state, actions, account} = use_app();
    const texts = create_picker_texts();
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

    // As stream_edit.ts, which asks before a private channel becomes
    // public or web-public.
    const opens_private_channel = (): boolean => props.channel.invite_only && !is_private();
    const [confirming_access, set_confirming_access] = createSignal<{
        save: () => Promise<void>;
    }>();

    async function subscribe(): Promise<void> {
        try {
            await actions.subscribe_to_channel(props.channel.stream_id);
        } catch {
            // The banner stays, and the user may try again.
        }
    }

    async function save_subscription(changes: Record<string, unknown>): Promise<void> {
        const params: Record<string, unknown> = group_setting_params(changes, props.channel);
        if (
            Object.hasOwn(changes, "privacy") ||
            Object.hasOwn(changes, "history_public_to_subscribers")
        ) {
            Object.assign(params, privacy_request_data(privacy(), history()));
        }
        if (Object.hasOwn(changes, "is_default_stream") || (is_private() && server_default())) {
            params["is_default_stream"] = is_default();
        }
        await update_channel(account, props.channel.stream_id, params);
    }

    return (
        <>
            <Show when={confirming_access()}>
                {(confirming) => (
                    <SettingsDialog
                        title={$t({defaultMessage: "Confirm changing access permissions"})}
                        submit_label={$t({defaultMessage: "Confirm"})}
                        on_submit={confirming().save}
                        on_close={() => {
                            set_confirming_access(undefined);
                        }}
                    >
                        <p>
                            {$t({
                                defaultMessage:
                                    "This change will make this channel's entire message history accessible according to the new configuration.",
                            })}
                        </p>
                    </SettingsDialog>
                )}
            </Show>
            <SettingsSubsection
                title={$t({defaultMessage: "Subscription management"})}
                status={
                    <SaveDiscardButtons
                        pending={props.pending}
                        save_disabled={texts.any()}
                        on_save={save_subscription}
                        confirm_save={
                            opens_private_channel()
                                ? (save) => {
                                      set_confirming_access({save});
                                  }
                                : undefined
                        }
                    />
                }
            >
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
                        history_needs_topics_permission()
                            ? history_needs_topics_reason()
                            : undefined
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
                <ChannelGroupField
                    channel={props.channel}
                    pending={props.pending}
                    texts={texts}
                    name="can_subscribe_group"
                    label={$t({defaultMessage: "Who can subscribe to this channel"})}
                    rich_label={<CanSubscribeLabel is_private={is_private()} />}
                    disabled={!may_edit_content()}
                />
                <ChannelGroupField
                    channel={props.channel}
                    pending={props.pending}
                    texts={texts}
                    name="can_add_subscribers_group"
                    label={$t({defaultMessage: "Who can subscribe anyone to this channel"})}
                    disabled={!may_edit_content()}
                />
                <ChannelGroupField
                    channel={props.channel}
                    pending={props.pending}
                    texts={texts}
                    name="can_remove_subscribers_group"
                    label={$t({defaultMessage: "Who can unsubscribe anyone from this channel"})}
                />
            </SettingsSubsection>
        </>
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
