// The "Permissions" tab of a channel's settings, as zulip/zulip's
// web/templates/stream_settings/channel_permissions.hbs with
// stream_edit.ts and stream_ui_updates.ts (Apache-2.0): who may
// access, post to, moderate and administer the channel. All changes
// are saved together, with one PATCH /streams/{id}.

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal} from "solid-js";

import {update_channel} from "../api/channels.ts";
import {group_setting_value_schema} from "../api/register.ts";
import {$t} from "../i18n.ts";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {SaveDiscardButtons, create_pending_changes} from "../settings/pending_changes.tsx";
import {SettingsSubsection} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {get_group_permission_setting_config} from "../state/group_permission_settings.ts";
import {normalize_group_setting_value} from "../state/group_setting_value.ts";
import type {ChannelInfo, GroupSettingValue, User} from "../state/types.ts";

import {ChannelAccessPermissions, access_params} from "./channel_access_permissions.tsx";
import {ChannelAdminOnlyTip} from "./channel_admin_only_tip.tsx";
import {group_setting_params} from "./channel_group_setting_params.ts";
import {
    ChannelOtherPermissions,
    has_topics_against_policy,
    other_permission_params,
} from "./channel_other_permissions.tsx";
import {ChannelPermissionGrid} from "./channel_permission_grid.tsx";
import {channel_permission_sections} from "./channel_permission_sections.ts";
import {
    are_topics_restricted,
    is_history_protected,
    shown_privacy,
} from "./channel_permission_values.ts";
import {
    can_change_permissions_requiring_content_access,
    can_change_permissions_requiring_metadata_access,
    can_set_realm_limited_setting,
} from "./channel_permissions.ts";
import {ChannelPersonCheck} from "./channel_person_check.tsx";
import {person_may} from "./channel_person_permissions.ts";
import {AdministratorsTip, topics_need_history_reason} from "./channel_setting_fields.tsx";
import type {ChannelGroupSettingName} from "./channel_settings_data.ts";

export function ChannelPermissionsTab(props: {channel: ChannelInfo}): JSX.Element {
    const {state, account} = use_app();
    const pending = create_pending_changes("permissions");

    // In the form the picker gives, so that a value compares equal to
    // the server's whenever it names the same groups and people.
    const server_value = (name: ChannelGroupSettingName): GroupSettingValue =>
        normalize_group_setting_value(props.channel[name], state);
    const value = (name: ChannelGroupSettingName): GroupSettingValue =>
        pending.value(name, () => server_value(name), group_setting_value_schema);

    const may_edit = (): boolean =>
        can_change_permissions_requiring_metadata_access(state, props.channel);
    const history_protected = (): boolean => is_history_protected(props.channel, pending);
    function is_disabled(name: ChannelGroupSettingName): boolean {
        if (!may_edit()) {
            return true;
        }
        switch (name) {
            case "can_subscribe_group":
            case "can_add_subscribers_group":
                return !can_change_permissions_requiring_content_access(state, props.channel);
            case "can_create_topic_group":
                return history_protected();
            case "can_delete_any_message_group":
            case "can_delete_own_message_group":
                return !can_set_realm_limited_setting(
                    state,
                    props.channel,
                    "realm_can_set_delete_message_policy_group",
                );
        }
        return false;
    }

    const [person_id, set_person_id] = createSignal<number>();
    const person = (): User | undefined => state.users[person_id() ?? -1];
    const allowed_names = createMemo((): ReadonlySet<ChannelGroupSettingName> => {
        const user = person();
        const names = new Set<ChannelGroupSettingName>();
        if (user === undefined) {
            return names;
        }
        for (const name of setting_names()) {
            if (
                person_may(state, user, name, {
                    privacy: shown_privacy(props.channel, pending),
                    value,
                })
            ) {
                names.add(name);
            }
        }
        return names;
    });
    // Those that this server has.
    const setting_names = createMemo(() =>
        channel_permission_sections()
            .flatMap((section) => section.fields.map(({name}) => name))
            .filter(
                (name) => get_group_permission_setting_config(name, "stream", state) !== undefined,
            ),
    );

    // As stream_edit.ts, which asks before a private channel becomes
    // public or web-public.
    const opens_private_channel = (): boolean =>
        props.channel.invite_only && shown_privacy(props.channel, pending) !== "private";
    const [confirming_access, set_confirming_access] = createSignal<{
        save: () => Promise<void>;
    }>();
    async function save(changes: Record<string, unknown>): Promise<void> {
        await update_channel(account, props.channel.stream_id, {
            ...group_setting_params(changes, props.channel),
            ...access_params(state, changes, props.channel, pending),
            ...other_permission_params(changes, props.channel, pending),
        });
    }

    return (
        // One subsection around all, for Enter in a field to save.
        <SettingsSubsection plain>
            <ChannelAdminOnlyTip channel={props.channel} />
            <ChannelAccessPermissions
                channel={props.channel}
                pending={pending}
                are_topics_restricted={are_topics_restricted(state, props.channel, pending)}
            />
            <div class="channel-permissions-heading">
                <div>
                    <h2 class="settings-subsection-title">
                        {$t({defaultMessage: "Who can do what"})}
                    </h2>
                    <Show when={may_edit()}>
                        <p class="channel-permissions-hint">
                            {$t({
                                defaultMessage:
                                    "Choose the lowest role that may. Higher roles are included.",
                            })}
                        </p>
                    </Show>
                </div>
                <ChannelPersonCheck
                    person={person()}
                    allowed_count={allowed_names().size}
                    permission_count={setting_names().length}
                    on_change={set_person_id}
                />
            </div>
            <ChannelPermissionGrid
                value={value}
                is_disabled={is_disabled}
                disabled_reason={(name) =>
                    name === "can_create_topic_group" && may_edit() && history_protected()
                        ? topics_need_history_reason()
                        : undefined
                }
                note={(name) =>
                    name === "can_subscribe_group" &&
                    shown_privacy(props.channel, pending) !== "private"
                        ? $t({
                              defaultMessage:
                                  "everyone except guests can subscribe to any public channel",
                          })
                        : undefined
                }
                is_allowed={(name) =>
                    person() === undefined ? undefined : allowed_names().has(name)
                }
                on_change={(name, next) => {
                    pending.set(name, next, server_value(name));
                }}
            />
            <AdministratorsTip />
            <ChannelOtherPermissions channel={props.channel} pending={pending} />
            <div class="channel-permissions-save">
                <SaveDiscardButtons
                    pending={pending}
                    save_disabled={has_topics_against_policy(state, props.channel, pending)}
                    on_save={save}
                    confirm_save={
                        opens_private_channel()
                            ? (save_changes) => {
                                  set_confirming_access({save: save_changes});
                              }
                            : undefined
                    }
                />
            </div>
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
        </SettingsSubsection>
    );
}
