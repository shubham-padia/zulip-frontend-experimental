// The dialogs that deactivate and reactivate users and bots, as
// zulip/zulip's web/src/user_deactivation_ui.ts and its
// confirm_deactivate_user.hbs, confirm_reactivate_user.hbs and
// confirm_reactivate_bot.hbs templates (Apache-2.0).

import "./user_dialogs.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, onSettled} from "solid-js";

import {group_setting_value_schema} from "../../api/register.ts";
import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {is_user_in_setting_group} from "../../state/user_groups.ts";
import {
    deactivate_bot,
    deactivate_own_user,
    deactivate_user,
    get_invites,
    reactivate_user,
} from "../api/users.ts";
import {bold, rich_t} from "../controls/rich_message.tsx";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsCheckbox} from "../settings_controls.tsx";
import {read_setting} from "../settings_data.ts";

// What else deactivating a user may delete, as the web app's
// settings_config.user_deactivation_action_values.
function deactivation_actions(): {key: string; label: string; deletes_messages: boolean}[] {
    return [
        {
            key: "delete_profile",
            label: $t({defaultMessage: "Name and profile picture"}),
            deletes_messages: false,
        },
        {
            key: "delete_public_channel_messages",
            label: $t({defaultMessage: "Messages in public channels"}),
            deletes_messages: true,
        },
        {
            key: "delete_private_channel_messages",
            label: $t({defaultMessage: "Messages in private channels"}),
            deletes_messages: true,
        },
        {
            key: "delete_direct_messages",
            label: $t({defaultMessage: "Direct messages"}),
            deletes_messages: true,
        },
    ];
}

export function DeactivateUserDialog(props: {user_id: number; on_close: () => void}): JSX.Element {
    const {state, account, actions} = use_app();
    const user = (): (typeof state.users)[number] | undefined => state.users[props.user_id];
    const is_self = (): boolean => props.user_id === state.current_user_id;
    const name = (): string => user()?.full_name ?? "";

    const [invite_count, set_invite_count] = createSignal(0);
    onSettled(() => {
        if (is_self()) {
            return;
        }
        // As the web app, the count needs a request; without it the
        // dialog leaves the count out.
        void (async () => {
            try {
                const invites = await get_invites(account);
                set_invite_count(
                    invites.filter((invite) => invite.invited_by_user_id === props.user_id).length,
                );
            } catch {
                set_invite_count(0);
            }
        })();
    });

    const owned_bots = createMemo(() =>
        Object.values(state.users)
            .filter((bot) => bot.is_bot && bot.is_active && bot.bot_owner_id === props.user_id)
            .map((bot) => bot.full_name)
            .toSorted((a, b) => a.localeCompare(b)),
    );
    // Messages may be deleted only by who may delete any message.
    const can_delete_messages = createMemo(() => {
        const group = read_setting(
            state.settings_data,
            "realm_can_delete_any_message_group",
            group_setting_value_schema,
        );
        return group !== undefined && is_user_in_setting_group(group, state.current_user_id, state);
    });
    const [send_email, set_send_email] = createSignal(false);
    const [comment, set_comment] = createSignal("");
    const [chosen, set_chosen] = createSignal<Record<string, true>>({});
    const realm_name = (): string => state.realm.realm_name;
    const realm_url = (): string => state.realm.realm_url;

    return (
        <Show
            when={!is_self()}
            fallback={
                <SettingsDialog
                    title={$t({defaultMessage: "Deactivate your account"})}
                    submit_label={$t({defaultMessage: "Deactivate"})}
                    submit_variant="danger"
                    on_submit={async () => {
                        await deactivate_own_user(account);
                        actions.log_out();
                    }}
                    on_close={props.on_close}
                >
                    <p>
                        {$t({
                            defaultMessage:
                                "By deactivating your account, you will be logged out immediately.",
                        })}
                    </p>
                    <p>
                        {$t({
                            defaultMessage:
                                "Note that any bots that you maintain will be disabled.",
                        })}
                    </p>
                    <p>
                        {$t({defaultMessage: "Are you sure you want to deactivate your account?"})}
                    </p>
                </SettingsDialog>
            }
        >
            <SettingsDialog
                title={$t({defaultMessage: "Deactivate {name}?"}, {name: name()})}
                submit_label={$t({defaultMessage: "Deactivate"})}
                submit_variant="danger"
                on_submit={async () => {
                    await deactivate_user(account, props.user_id, {
                        actions: chosen(),
                        ...(send_email() && {notification_comment: comment()}),
                    });
                }}
                on_close={props.on_close}
            >
                <p>
                    <Show
                        when={user()?.delivery_email}
                        fallback={rich_t(
                            {
                                defaultMessage:
                                    "When you deactivate <b>{name}</b>, they will be immediately logged out.",
                            },
                            {name: name(), b: bold},
                        )}
                    >
                        {(email) =>
                            rich_t(
                                {
                                    defaultMessage:
                                        "When you deactivate <b>{name}</b> {email}, they will be immediately logged out.",
                                },
                                {name: name(), email: `<${email()}>`, b: bold},
                            )
                        }
                    </Show>
                </p>
                <p>
                    {$t({
                        defaultMessage:
                            "Their password will be cleared from our systems, and any bots they maintain will be disabled.",
                    })}
                </p>
                <Show when={invite_count() > 0}>
                    <p>
                        {rich_t(
                            {
                                defaultMessage:
                                    "<b>{name}</b> has {count, plural, one {# unexpired invitation} other {# unexpired invitations}}.",
                            },
                            {name: name(), count: invite_count(), b: bold},
                        )}
                    </p>
                </Show>
                <Show when={owned_bots().length > 0}>
                    <p class="settings-dialog-list-intro">
                        {$t({defaultMessage: "They administer the following bots:"})}
                    </p>
                    <ul class="settings-dialog-list">
                        <For each={owned_bots()}>{(bot_name) => <li>{bot_name}</li>}</For>
                    </ul>
                </Show>
                <SettingsCheckbox
                    label={$t({defaultMessage: "Notify this user by email?"})}
                    checked={send_email()}
                    on_change={set_send_email}
                />
                <Show when={send_email()}>
                    <div class="deactivate-user-email">
                        <p>
                            <strong>{$t({defaultMessage: "Subject"})}:</strong>{" "}
                            {$t(
                                {
                                    defaultMessage:
                                        "Notification of account deactivation on {realm_name}",
                                },
                                {realm_name: realm_name()},
                            )}
                        </p>
                        <p>
                            {rich_t(
                                {
                                    defaultMessage:
                                        "Your Zulip account on <link></link> has been deactivated, and you will no longer be able to log in.",
                                },
                                {
                                    link: () => <a href={realm_url()}>{realm_url()}</a>,
                                },
                            )}
                        </p>
                        <p>
                            {$t({
                                defaultMessage:
                                    "The administrators provided the following comment:",
                            })}
                        </p>
                        <textarea
                            class="settings-textarea deactivate-user-comment"
                            rows={8}
                            maxlength={2000}
                            aria-label={$t({defaultMessage: "Comment"})}
                            value={comment()}
                            onInput={(event) => {
                                set_comment(event.currentTarget.value);
                            }}
                        />
                    </div>
                </Show>
                <div class="deactivate-user-actions">
                    <p class="deactivate-user-actions-label">
                        {$t({defaultMessage: "Choose content to delete"})}
                    </p>
                    <For
                        each={deactivation_actions().filter(
                            (action) => !action.deletes_messages || can_delete_messages(),
                        )}
                    >
                        {(action) => (
                            <SettingsCheckbox
                                class="deactivate-user-action"
                                label={action.label}
                                checked={chosen()[action.key] === true}
                                on_change={(checked) => {
                                    set_chosen((all) => {
                                        const next = {...all};
                                        if (checked) {
                                            next[action.key] = true;
                                        } else {
                                            Reflect.deleteProperty(next, action.key);
                                        }
                                        return next;
                                    });
                                }}
                            />
                        )}
                    </For>
                </div>
            </SettingsDialog>
        </Show>
    );
}

export function DeactivateBotDialog(props: {bot_id: number; on_close: () => void}): JSX.Element {
    const {state, account} = use_app();
    return (
        <SettingsDialog
            title={$t(
                {defaultMessage: "Deactivate {name}?"},
                {name: state.users[props.bot_id]?.full_name ?? ""},
            )}
            submit_label={$t({defaultMessage: "Deactivate"})}
            submit_variant="danger"
            on_submit={async () => {
                await deactivate_bot(account, props.bot_id);
            }}
            on_close={props.on_close}
        >
            <p>
                {$t({
                    defaultMessage:
                        "A deactivated bot cannot send messages, access data, or take any other action.",
                })}
            </p>
        </SettingsDialog>
    );
}

export function ReactivateUserDialog(props: {user_id: number; on_close: () => void}): JSX.Element {
    const {state, account} = use_app();
    const user = (): (typeof state.users)[number] | undefined => state.users[props.user_id];
    const name = (): string => user()?.full_name ?? "";
    // A bot whose owner is deactivated gets the reactivating user as
    // its owner, and a new API key.
    const deactivated_owner = (): string | undefined => {
        const owner_id = user()?.bot_owner_id;
        const owner =
            owner_id === null || owner_id === undefined ? undefined : state.users[owner_id];
        return owner !== undefined && !owner.is_active ? owner.full_name : undefined;
    };
    return (
        <SettingsDialog
            title={$t({defaultMessage: "Reactivate {name}"}, {name: name()})}
            submit_label={$t({defaultMessage: "Confirm"})}
            on_submit={async () => {
                await reactivate_user(account, props.user_id);
            }}
            on_close={props.on_close}
        >
            <Show
                when={user()?.is_bot === true}
                fallback={
                    <p>
                        {rich_t(
                            {
                                defaultMessage:
                                    "<b>{name}</b> will have the same role, channel subscriptions, user group memberships, and other settings and permissions as they did prior to deactivation.",
                            },
                            {name: name(), b: bold},
                        )}
                    </p>
                }
            >
                <p>
                    {rich_t(
                        {
                            defaultMessage:
                                "<b>{name}</b> will have the same properties as it did prior to deactivation, including role, owner and channel subscriptions.",
                        },
                        {name: name(), b: bold},
                    )}
                </p>
                <Show when={deactivated_owner()}>
                    {(owner) => (
                        <p>
                            {rich_t(
                                {
                                    defaultMessage:
                                        "Because the original owner of this bot <b>{owner}</b> is deactivated, you will become the owner for this bot.",
                                },
                                {owner: owner(), b: bold},
                            )}{" "}
                            {$t({
                                defaultMessage:
                                    "The bot's API key will be regenerated, so any integrations using it will need to be updated with the new key.",
                            })}
                        </p>
                    )}
                </Show>
            </Show>
        </SettingsDialog>
    );
}
