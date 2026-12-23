// The user card's menu, and the questions that muting and
// reactivating the user ask first.

import "./user_card.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createSignal} from "solid-js";

import {reply_mentioning} from "../compose/compose_reply.ts";
import {compose_controller} from "../compose/compose_state.ts";
import {CopyButton} from "../controls/copy_button.tsx";
import {copy_text} from "../copy_text.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {
    AtSignIcon,
    EyeIcon,
    EyeOffIcon,
    IdCardIcon,
    MessageSquareIcon,
    SendDirectMessageIcon,
    SmileIcon,
    UserCogIcon,
    UserGroupIcon,
    UserIcon,
    UserPlusIcon,
    WrenchIcon,
} from "../icons.tsx";
import {narrow_to_hash} from "../narrow_url.ts";
import {close_overlay} from "../routing/narrow_route.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import {is_organization_admin} from "../state/permissions.ts";
import type {AppState, Message, User} from "../state/types.ts";
import {reactivation_text} from "../user_profile/user_profile_data.ts";
import {open_user_profile, opens_profile_as_modal} from "../user_profile/user_profile_request.ts";
import {user_profile_hash} from "../user_profile/user_profile_route.ts";
import {has_user_status} from "../user_status/status_emoji.ts";
import {user_status_overlay} from "../user_status/user_status_dialog.tsx";

import {PopoverMenuItem, PopoverMenuSeparator, focus_first_item} from "./popover.tsx";
import {PopoverConfirm} from "./popover_confirm.tsx";
import {
    can_direct_message,
    profile_long_text_fields,
    user_mention_syntax,
} from "./user_card_data.ts";

type UserCardView = "menu" | "confirm_mute" | "confirm_reactivate";

export function user_dm_hash(state: AppState, user_id: number): string {
    return narrow_to_hash({kind: "dm", user_ids: [user_id]}, make_narrow_url_context(state));
}

// Zulip's sender narrow, whose slug is the DM narrow's.
export function sent_by_hash(dm_hash: string): string {
    return dm_hash.replace(/^#narrow\/dm\//, "#narrow/sender/");
}

export function UserCardActions(props: {
    user: User;
    // The message the card opened from, if any.
    message_id: number | undefined;
}): JSX.Element {
    const {state, actions} = use_app();
    const [view, set_view] = createSignal<UserCardView>("menu");
    let actions_element: HTMLDivElement | undefined;
    function show_view(next: UserCardView): void {
        set_view(next);
        focus_first_item(() => actions_element);
    }

    const message = (): Message | undefined =>
        props.message_id === undefined ? undefined : state.messages[props.message_id];
    // As the web app, the card of a message's sender shows the
    // shortcuts that act on the selected message.
    const is_sender_card = (): boolean => message()?.sender_id === props.user.user_id;
    const is_me = (): boolean => props.user.user_id === state.current_user_id;
    const is_muted = (): boolean => state.muted_user_ids[props.user.user_id] !== undefined;
    // As the web app: administrators manage everyone but themselves
    // and the server's own bots.
    const can_manage = (): boolean =>
        is_organization_admin(state) && !is_me() && !props.user.is_system_bot;
    const dm_hash = (): string => user_dm_hash(state, props.user.user_id);

    async function copy_mention(): Promise<void> {
        await copy_text(user_mention_syntax(state, props.user));
    }

    const invisible = (): boolean => !state.user_settings.presence_enabled;
    async function toggle_invisible(): Promise<void> {
        await report_failure(state, actions.change_settings({presence_enabled: invisible()}));
    }

    // The profile has a URL of its own, but opens over an overlay as a
    // modal, which keeps the overlay's.
    const over_overlay = opens_profile_as_modal(window.location.hash);
    const profile_href = (): string | undefined =>
        over_overlay ? undefined : user_profile_hash(props.user.user_id);
    function show_profile_over_overlay(): void {
        if (over_overlay) {
            open_user_profile(props.user.user_id);
        }
    }

    // As the web app, the compose box opens to the user, without
    // leaving the view. A view without the box goes to the
    // conversation, whose box opens.
    async function start_direct_message(): Promise<void> {
        const user_id = props.user.user_id;
        const hash = dm_hash();
        const overlay_closed = close_overlay();
        if (overlay_closed !== undefined) {
            await overlay_closed;
        }
        const started = compose_controller(state).request({
            kind: "start",
            options: {message_type: "dm", trigger: "user_card", user_ids: [user_id]},
        });
        if (!started) {
            window.location.hash = hash;
        }
    }

    async function set_muted(muted: boolean): Promise<void> {
        await report_failure(state, actions.set_user_muted(props.user.user_id, muted));
    }

    async function reactivate(): Promise<void> {
        await report_failure(state, actions.reactivate_user(props.user.user_id));
    }

    return (
        <div
            ref={(element) => {
                actions_element = element;
            }}
            class="user-card-actions"
            role={view() === "menu" && !state.is_spectator ? "menu" : undefined}
            aria-label={state.is_spectator ? undefined : $t({defaultMessage: "User actions"})}
        >
            <Switch>
                <Match when={view() === "menu"}>
                    <Show when={!state.is_spectator && !is_me()}>
                        <div class="user-card-main-actions" role="none">
                            <Show
                                when={props.user.is_active && can_direct_message(state, props.user)}
                            >
                                <PopoverMenuItem
                                    class="user-card-main-action"
                                    icon={<SendDirectMessageIcon class="popover-menu-item-icon" />}
                                    label={$t({defaultMessage: "Message"})}
                                    full_name={$t({defaultMessage: "Send direct message"})}
                                    hotkey={is_sender_card() ? "Shift R" : undefined}
                                    on_click={() => {
                                        void start_direct_message();
                                    }}
                                />
                            </Show>
                            <Show
                                when={message()}
                                fallback={
                                    <PopoverMenuItem
                                        class="user-card-main-action"
                                        icon={<AtSignIcon class="popover-menu-item-icon" />}
                                        label={$t({defaultMessage: "Copy mention"})}
                                        full_name={$t({
                                            defaultMessage: "Copy mention syntax",
                                        })}
                                        on_click={() => {
                                            void copy_mention();
                                        }}
                                    />
                                }
                            >
                                {(shown_message) => (
                                    <PopoverMenuItem
                                        class="user-card-main-action"
                                        icon={<AtSignIcon class="popover-menu-item-icon" />}
                                        label={$t({defaultMessage: "Mention"})}
                                        full_name={
                                            props.user.is_bot
                                                ? $t({
                                                      defaultMessage: "Reply mentioning bot",
                                                  })
                                                : $t({
                                                      defaultMessage: "Reply mentioning user",
                                                  })
                                        }
                                        hotkey={is_sender_card() ? "@" : undefined}
                                        on_click={() => {
                                            reply_mentioning({
                                                message: shown_message(),
                                                mention: user_mention_syntax(state, props.user),
                                                state,
                                                compose: compose_controller(state),
                                            });
                                        }}
                                    />
                                )}
                            </Show>
                        </div>
                    </Show>
                    {/* As user_card_popover_custom_fields.hbs:
                        long text fields are only named, and
                        open the full profile. */}
                    <For each={profile_long_text_fields(state, props.user)}>
                        {(field) => (
                            <div class="user-card-long-text-field" role="none">
                                <PopoverMenuItem
                                    icon={<IdCardIcon class="popover-menu-item-icon" />}
                                    label={field.name}
                                    href={profile_href()}
                                    on_click={show_profile_over_overlay}
                                />
                                <CopyButton
                                    size="small"
                                    class="user-card-copy-button"
                                    text={field.text}
                                    label={$t({defaultMessage: "Copy"})}
                                />
                            </div>
                        )}
                    </For>
                    <Show when={!state.is_spectator}>
                        <PopoverMenuItem
                            icon={<UserIcon class="popover-menu-item-icon" />}
                            label={
                                is_me()
                                    ? $t({defaultMessage: "View your profile"})
                                    : $t({defaultMessage: "View profile"})
                            }
                            href={profile_href()}
                            on_click={show_profile_over_overlay}
                        />
                        <Show when={is_me()}>
                            <PopoverMenuItem
                                icon={<WrenchIcon class="popover-menu-item-icon" />}
                                label={$t({defaultMessage: "Edit your profile"})}
                                href="#settings/profile"
                            />
                            <PopoverMenuItem
                                icon={<SmileIcon class="popover-menu-item-icon" />}
                                label={
                                    has_user_status(state, props.user.user_id)
                                        ? $t({defaultMessage: "Edit status"})
                                        : $t({defaultMessage: "Set status"})
                                }
                                hotkey="Shift Y"
                                on_click={() => {
                                    user_status_overlay(state).set_open(true);
                                }}
                            />
                            <PopoverMenuItem
                                icon={
                                    invisible() ? (
                                        <EyeIcon class="popover-menu-item-icon" />
                                    ) : (
                                        <EyeOffIcon class="popover-menu-item-icon" />
                                    )
                                }
                                label={
                                    invisible()
                                        ? $t({
                                              defaultMessage: "Turn off invisible mode",
                                          })
                                        : $t({defaultMessage: "Go invisible"})
                                }
                                on_click={() => {
                                    void toggle_invisible();
                                }}
                            />
                        </Show>
                        <PopoverMenuSeparator />
                    </Show>
                    {/* As in Zulip, not even the links are for
                        spectators. */}
                    <Show when={!state.is_spectator}>
                        <PopoverMenuItem
                            icon={<UserGroupIcon class="popover-menu-item-icon" />}
                            label={
                                is_me()
                                    ? $t({defaultMessage: "View messages with yourself"})
                                    : $t({defaultMessage: "View direct messages"})
                            }
                            href={dm_hash()}
                        />
                        <PopoverMenuItem
                            icon={<MessageSquareIcon class="popover-menu-item-icon" />}
                            label={$t({defaultMessage: "View messages sent"})}
                            href={sent_by_hash(dm_hash())}
                        />
                    </Show>
                    <Show when={!state.is_spectator && !is_me()}>
                        <PopoverMenuSeparator />
                        {/* As in Zulip, muting asks first, and
                            unmuting does not. */}
                        <PopoverMenuItem
                            icon={
                                is_muted() ? (
                                    <EyeIcon class="popover-menu-item-icon" />
                                ) : (
                                    <EyeOffIcon class="popover-menu-item-icon" />
                                )
                            }
                            label={
                                props.user.is_bot
                                    ? is_muted()
                                        ? $t({defaultMessage: "Unmute this bot"})
                                        : $t({defaultMessage: "Mute this bot"})
                                    : is_muted()
                                      ? $t({defaultMessage: "Unmute this user"})
                                      : $t({defaultMessage: "Mute this user"})
                            }
                            keep_open={!is_muted()}
                            on_click={() => {
                                if (is_muted()) {
                                    void set_muted(false);
                                } else {
                                    show_view("confirm_mute");
                                }
                            }}
                        />
                    </Show>
                    <Show when={can_manage()}>
                        <PopoverMenuSeparator />
                        <PopoverMenuItem
                            icon={<UserCogIcon class="popover-menu-item-icon" />}
                            label={
                                props.user.is_bot
                                    ? $t({defaultMessage: "Manage this bot"})
                                    : $t({defaultMessage: "Manage this user"})
                            }
                            on_click={() => {
                                open_user_profile(props.user.user_id, "manage");
                            }}
                        />
                        <Show when={!props.user.is_active}>
                            <PopoverMenuItem
                                icon={<UserPlusIcon class="popover-menu-item-icon" />}
                                label={
                                    props.user.is_bot
                                        ? $t({defaultMessage: "Reactivate this bot"})
                                        : $t({defaultMessage: "Reactivate this user"})
                                }
                                keep_open
                                on_click={() => {
                                    show_view("confirm_reactivate");
                                }}
                            />
                        </Show>
                    </Show>
                </Match>
                <Match when={view() === "confirm_reactivate"}>
                    <PopoverConfirm
                        question={$t(
                            {defaultMessage: "Reactivate {name}"},
                            {name: props.user.full_name},
                        )}
                        detail={reactivation_text(state, props.user)}
                        confirm_label={$t({defaultMessage: "Confirm"})}
                        on_cancel={() => {
                            show_view("menu");
                        }}
                        on_confirm={() => {
                            void reactivate();
                        }}
                    />
                </Match>
                <Match when={view() === "confirm_mute"}>
                    <PopoverConfirm
                        question={$t({defaultMessage: "Mute user"})}
                        detail={$t(
                            {
                                defaultMessage:
                                    "Are you sure you want to mute {user_name}? Messages sent by muted users will never trigger notifications, will be marked as read, and will be hidden.",
                            },
                            {user_name: props.user.full_name},
                        )}
                        help_url="/help/mute-a-user"
                        confirm_label={$t({defaultMessage: "Confirm"})}
                        on_cancel={() => {
                            show_view("menu");
                        }}
                        on_confirm={() => {
                            void set_muted(true);
                        }}
                    />
                </Match>
            </Switch>
        </div>
    );
}
