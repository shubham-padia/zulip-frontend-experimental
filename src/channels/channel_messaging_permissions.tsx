// Who may post to a channel and start topics in it, among its
// permissions.

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {update_channel} from "../api/channels.ts";
import {channel_topics_policy_schema} from "../api/register.ts";
import {$t} from "../i18n.ts";
import {create_picker_texts} from "../settings/controls/picker_texts.ts";
import type {PendingChanges} from "../settings/pending_changes.tsx";
import {SaveDiscardButtons} from "../settings/pending_changes.tsx";
import {SettingsBanner, SettingsSubsection} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import type {ChannelInfo, ChannelTopicsPolicy} from "../state/types.ts";
import {$t_jsx} from "../t_jsx.tsx";
import {get_final_topic_display_name} from "../topics.ts";

import {ChannelGroupField} from "./channel_group_field.tsx";
import {group_setting_params} from "./channel_group_setting_params.ts";
import {
    can_change_permissions_requiring_metadata_access,
    can_set_realm_limited_setting,
} from "./channel_permissions.ts";
import {TopicsPolicyField, topics_need_history_reason} from "./channel_setting_fields.tsx";
import {
    channel_create_topic_feature_level,
    channel_topics_policy_feature_level,
} from "./channel_settings_data.ts";

export function ChannelMessagingPermissions(props: {
    channel: ChannelInfo;
    pending: PendingChanges;
    // Whether some subscribers cannot see older messages, saved or not.
    is_history_protected: boolean;
}): JSX.Element {
    const {state, actions, account} = use_app();
    const texts = create_picker_texts();
    const may_edit = (): boolean =>
        can_change_permissions_requiring_metadata_access(state, props.channel);
    const feature_level = (): number => state.realm.zulip_feature_level;
    const empty_topic_name = (): string => get_final_topic_display_name("", state.realm);
    const topics_policy = (): ChannelTopicsPolicy =>
        props.pending.value(
            "topics_policy",
            () => props.channel.topics_policy,
            channel_topics_policy_schema,
        );

    // The server refuses the policy while the channel has other
    // topics, so say so before saving, as the web app.
    const has_other_topics = createMemo(
        () =>
            topics_policy() === "empty_topic_only" &&
            props.channel.topics_policy !== "empty_topic_only" &&
            (state.topics[props.channel.stream_id] ?? []).some(({topic}) => topic !== ""),
    );

    return (
        <SettingsSubsection
            title={$t({defaultMessage: "Messaging permissions"})}
            status={
                <SaveDiscardButtons
                    pending={props.pending}
                    save_disabled={has_other_topics() || texts.any()}
                    on_save={async (changes) => {
                        const params: Record<string, unknown> = group_setting_params(
                            changes,
                            props.channel,
                        );
                        if (Object.hasOwn(changes, "topics_policy")) {
                            params["topics_policy"] = topics_policy();
                        }
                        await update_channel(account, props.channel.stream_id, params);
                    }}
                />
            }
        >
            <ChannelGroupField
                channel={props.channel}
                pending={props.pending}
                texts={texts}
                name="can_send_message_group"
                label={$t({defaultMessage: "Who can post to this channel"})}
                help_url="/help/channel-posting-policy"
            />
            <Show when={feature_level() >= channel_create_topic_feature_level}>
                <ChannelGroupField
                    channel={props.channel}
                    pending={props.pending}
                    texts={texts}
                    name="can_create_topic_group"
                    label={$t({defaultMessage: "Who can start new topics"})}
                    help_url="/help/configure-who-can-start-new-topics"
                    disabled={props.is_history_protected}
                    disabled_reason={
                        props.is_history_protected ? topics_need_history_reason() : undefined
                    }
                />
            </Show>
            <Show when={feature_level() >= channel_topics_policy_feature_level}>
                <TopicsPolicyField
                    id="id_topics_policy"
                    value={topics_policy()}
                    disabled={
                        !may_edit() ||
                        !can_set_realm_limited_setting(
                            state,
                            props.channel,
                            "realm_can_set_topics_policy_group",
                        )
                    }
                    on_change={(value) => {
                        props.pending.set("topics_policy", value, props.channel.topics_policy);
                        if (value === "empty_topic_only") {
                            actions.load_channel_topics(props.channel.stream_id);
                        }
                    }}
                />
                <Show when={has_other_topics()}>
                    <SettingsBanner variant="danger">
                        {$t_jsx(
                            {
                                defaultMessage:
                                    "To enable this configuration, all messages in this channel must be in the <i>{empty_topic_name}</i> topic. Consider <z-link-rename>renaming</z-link-rename> other topics to <i>{empty_topic_name}</i>.",
                            },
                            {
                                empty_topic_name: empty_topic_name(),
                                i: (chunks) => <i>{chunks}</i>,
                                "z-link-rename": (chunks) => (
                                    <a
                                        href={`${state.realm.realm_url}/help/rename-a-topic`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        {chunks}
                                    </a>
                                ),
                            },
                        )}
                    </SettingsBanner>
                </Show>
            </Show>
        </SettingsSubsection>
    );
}
