// Who may moderate a channel, among its permissions.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {update_channel} from "../api/channels.ts";
import {$t} from "../i18n.ts";
import {create_picker_texts} from "../settings/controls/picker_texts.ts";
import {SaveDiscardButtons, create_pending_changes} from "../settings/pending_changes.tsx";
import {SettingsSubsection} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import type {ChannelInfo} from "../state/types.ts";

import {ChannelGroupField} from "./channel_group_field.tsx";
import {group_setting_params} from "./channel_group_setting_params.ts";
import {can_set_realm_limited_setting} from "./channel_permissions.ts";

export function ChannelModerationPermissions(props: {channel: ChannelInfo}): JSX.Element {
    const {state, account} = use_app();
    const moderation = create_pending_changes("moderation");
    const texts = create_picker_texts();
    const feature_level = (): number => state.realm.zulip_feature_level;
    const may_set_delete_policy = (): boolean =>
        can_set_realm_limited_setting(
            state,
            props.channel,
            "realm_can_set_delete_message_policy_group",
        );

    return (
        <SettingsSubsection
            title={$t({defaultMessage: "Moderation permissions"})}
            status={
                <SaveDiscardButtons
                    pending={moderation}
                    save_disabled={texts.any()}
                    on_save={async (changes) =>
                        update_channel(
                            account,
                            props.channel.stream_id,
                            group_setting_params(changes, props.channel),
                        )
                    }
                />
            }
        >
            <ChannelGroupField
                channel={props.channel}
                pending={moderation}
                texts={texts}
                name="can_move_messages_within_channel_group"
                label={$t({defaultMessage: "Who can move messages inside this channel"})}
            />
            <ChannelGroupField
                channel={props.channel}
                pending={moderation}
                texts={texts}
                name="can_move_messages_out_of_channel_group"
                label={$t({defaultMessage: "Who can move messages out of this channel"})}
            />
            <Show when={feature_level() >= 402}>
                <ChannelGroupField
                    channel={props.channel}
                    pending={moderation}
                    texts={texts}
                    name="can_resolve_topics_group"
                    label={$t({defaultMessage: "Who can resolve topics in this channel"})}
                />
            </Show>
            <ChannelGroupField
                channel={props.channel}
                pending={moderation}
                texts={texts}
                name="can_delete_any_message_group"
                label={$t({defaultMessage: "Who can delete any message in this channel"})}
                disabled={!may_set_delete_policy()}
            />
            <ChannelGroupField
                channel={props.channel}
                pending={moderation}
                texts={texts}
                name="can_delete_own_message_group"
                label={$t({defaultMessage: "Who can delete their own messages in this channel"})}
                disabled={!may_set_delete_policy()}
            />
        </SettingsSubsection>
    );
}
