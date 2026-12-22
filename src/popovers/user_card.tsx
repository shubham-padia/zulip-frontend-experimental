// The user card, as zulip/zulip's user_card_popover.hbs
// (Apache-2.0), in the Frosted look of the prototype's .ucard. It
// opens from a message's avatar or sender name, and from a user in
// the user list, with the items this client supports.

import "./user_card.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal, onSettled, untrack} from "solid-js";

import {reply_mentioning} from "../compose/compose_reply.ts";
import {compose_controller} from "../compose/compose_state.ts";
import {has_mac_keyboard} from "../compose/compose_textarea.ts";
import {hotkey_name} from "../hotkeys/hotkey_name.ts";
import {$t} from "../i18n.ts";
import {
    AtSignIcon,
    BotIcon,
    ClockIcon,
    DismissIcon,
    EyeIcon,
    EyeOffIcon,
    IdCardIcon,
    MailIcon,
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
import {emoji_code_to_text} from "../rendered_markdown/emoji.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import {is_organization_admin} from "../state/permissions.ts";
import {presence_status} from "../state/presence.ts";
import type {Message, User} from "../state/types.ts";
import {date_joined_text, reactivation_text} from "../user_profile/user_profile_data.ts";
import {open_user_profile} from "../user_profile/user_profile_request.ts";
import {user_profile_hash} from "../user_profile/user_profile_route.ts";
import {cleared_status} from "../user_status/user_status_data.ts";
import {user_status_overlay} from "../user_status/user_status_dialog.tsx";

import type {PopoverAnchor, PopoverCloseReason} from "./popover.tsx";
import {Popover, PopoverMenuItem, PopoverMenuSeparator} from "./popover.tsx";
import type {PopoverPlacement} from "./popover_position.ts";
import {replace_popover} from "./popover_state.ts";
import {UserCardCopyButton} from "./user_card_copy_button.tsx";
import {
    can_direct_message,
    last_seen_status,
    needs_presence_fetch,
    profile_field_types,
    profile_long_text_fields,
    profile_summary_fields,
    user_card_role_text,
    user_local_time,
    user_mention_syntax,
} from "./user_card_data.ts";

// How often the card's local time and "Active ... ago" refresh while
// it is open.
const CLOCK_INTERVAL_MS = 30_000;

type UserCardView = "menu" | "confirm_mute" | "confirm_reactivate";

// A question the card asks before an action, in place of the web
// app's confirmation dialogs.
function UserCardConfirm(props: {
    question: string;
    text: string;
    confirm_label: string;
    on_cancel: () => void;
    on_confirm: () => void;
}): JSX.Element {
    return (
        <div
            class="popover-menu-confirm user-card-confirm"
            role="group"
            aria-label={props.question}
        >
            <p class="popover-menu-confirm-question">{props.question}</p>
            <p class="user-card-confirm-text">{props.text}</p>
            <div class="popover-menu-confirm-buttons">
                <button
                    type="button"
                    class="popover-menu-item popover-menu-confirm-button"
                    role="menuitem"
                    data-keep-open=""
                    onClick={() => {
                        props.on_cancel();
                    }}
                >
                    {$t({defaultMessage: "Cancel"})}
                </button>
                <button
                    type="button"
                    class="popover-menu-item popover-menu-confirm-button user-card-confirm-button"
                    role="menuitem"
                    onClick={() => {
                        props.on_confirm();
                    }}
                >
                    {props.confirm_label}
                </button>
            </div>
        </div>
    );
}

// The user's email, as user_card_popover.init_email_clipboard: an
// email too long for the card is cut short, and gets a copy button
// and its full text on hover.
function UserCardEmail(props: {email: string}): JSX.Element {
    const [overflows, set_overflows] = createSignal(false);
    let text_element: HTMLSpanElement | undefined;
    function measure(): void {
        if (text_element !== undefined) {
            set_overflows(text_element.clientWidth < text_element.scrollWidth);
        }
    }
    onSettled(() => {
        measure();
        if (typeof ResizeObserver === "undefined" || text_element === undefined) {
            return undefined;
        }
        // The card lays out after it opens, and the email can change.
        const observer = new ResizeObserver(measure);
        observer.observe(text_element);
        return () => {
            observer.disconnect();
        };
    });
    return (
        <div class="user-card-meta-row user-card-email">
            <MailIcon class="user-card-meta-icon" />
            <span
                ref={(element) => {
                    text_element = element;
                }}
                class="user-card-email-text"
                data-tooltip={overflows() ? props.email : undefined}
            >
                {props.email}
            </span>
            <Show when={overflows()}>
                <UserCardCopyButton text={props.email} label={$t({defaultMessage: "Copy email"})} />
            </Show>
        </div>
    );
}

// The card of a user the client does not know, such as one that the
// organization's settings keep the current user from seeing, as
// user_card_popover_for_unknown_user.hbs.
function UnknownUserCard(props: {
    user_id: number;
    sent_by_hash: string;
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    return (
        <Popover
            anchor={props.anchor}
            placement={props.placement}
            label={$t({defaultMessage: "Unknown user"})}
            role="dialog"
            class="user-card user-card-unknown"
            on_close={props.on_close}
        >
            <div class="user-card-header">
                <span class="user-card-avatar-container">
                    <img class="user-card-avatar" src={`/avatar/${props.user_id}`} alt="" />
                </span>
                <div class="user-card-header-text">
                    <div class="user-card-name">{$t({defaultMessage: "Unknown user"})}</div>
                </div>
            </div>
            <div
                class="user-card-actions"
                role="menu"
                aria-label={$t({defaultMessage: "User actions"})}
            >
                <PopoverMenuItem
                    icon={<MessageSquareIcon class="popover-menu-item-icon" />}
                    label={$t({defaultMessage: "View messages sent"})}
                    href={props.sent_by_hash}
                />
            </div>
        </Popover>
    );
}

// The card of a deleted user, of whom only the name is left, as
// user_card_popover_for_deleted_user.hbs.
function DeletedUserCard(props: {
    user: User;
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    return (
        <Popover
            anchor={props.anchor}
            placement={props.placement}
            label={props.user.full_name}
            role="dialog"
            class="user-card"
            on_close={props.on_close}
        >
            <div class="user-card-header">
                <span class="user-card-avatar-container">
                    <img
                        class="user-card-avatar"
                        src={props.user.avatar_url ?? `/avatar/${props.user.user_id}`}
                        alt=""
                    />
                </span>
                <div class="user-card-header-text">
                    <div class="user-card-name">
                        {props.user.full_name}
                        <Show when={props.user.is_bot}>
                            <BotIcon class="user-card-bot-icon" />
                        </Show>
                    </div>
                    <div class="user-card-role">
                        {$t({defaultMessage: "This user has been deleted."})}
                    </div>
                </div>
            </div>
        </Popover>
    );
}

export function UserCard(props: {
    user_id: number;
    // The message the card opened from, if any.
    message_id?: number | undefined;
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const url_context = make_narrow_url_context(state);
    const [now, set_now] = createSignal(new Date());
    onSettled(() => {
        const timer = setInterval(() => {
            set_now(new Date());
        }, CLOCK_INTERVAL_MS);
        return () => {
            clearInterval(timer);
        };
    });

    // As the web app, the card shows "Loading…" while it asks the
    // server when a user the client knows no activity of was last
    // active. Untracked: only opening the card asks.
    const fetches_presence = untrack(() => {
        const opened_user = state.users[props.user_id];
        return opened_user !== undefined && needs_presence_fetch(state, opened_user);
    });
    const [presence_loading, set_presence_loading] = createSignal(fetches_presence);
    async function load_presence(): Promise<void> {
        try {
            await actions.load_user_presence(props.user_id);
        } finally {
            // The answer may be of activity after the card opened.
            set_now(new Date());
            set_presence_loading(false);
        }
    }
    onSettled(() => {
        if (fetches_presence) {
            void load_presence();
        }
    });

    const [view, set_view] = createSignal<UserCardView>("menu");
    let actions_element: HTMLDivElement | undefined;
    function show_view(next: UserCardView): void {
        set_view(next);
        queueMicrotask(() => {
            actions_element?.querySelector<HTMLElement>(".popover-menu-item")?.focus();
        });
    }

    const user = createMemo(() => state.users[props.user_id]);
    // As the web app, a system bot shows no owner.
    const bot_owner = createMemo(() => {
        const current = user();
        return current?.is_bot === true && !current.is_system_bot && current.bot_owner_id !== null
            ? state.users[current.bot_owner_id]
            : undefined;
    });
    const message = (): Message | undefined =>
        props.message_id === undefined ? undefined : state.messages[props.message_id];
    // As the web app, the card of a message's sender shows the
    // shortcuts that act on the selected message.
    const is_sender_card = (): boolean => message()?.sender_id === props.user_id;
    const is_me = (): boolean => props.user_id === state.current_user_id;
    const is_muted = (): boolean => state.muted_user_ids[props.user_id] !== undefined;
    // As the web app: administrators manage everyone but themselves
    // and the server's own bots.
    const can_manage = (): boolean =>
        is_organization_admin(state) && !is_me() && user()?.is_system_bot === false;
    const status = createMemo(() => presence_status(state, props.user_id));
    const status_text = (): string | undefined => state.user_status_texts[props.user_id];
    const status_emoji = (): string | undefined => {
        const emoji = state.user_status_emoji[props.user_id];
        return emoji?.reaction_type === "unicode_emoji"
            ? emoji_code_to_text(emoji.emoji_code)
            : undefined;
    };
    const dm_hash = (): string =>
        narrow_to_hash({kind: "dm", user_ids: [props.user_id]}, url_context);
    // Zulip's sender narrow, whose slug is the DM narrow's.
    const sent_by_hash = (): string => dm_hash().replace(/^#narrow\/dm\//, "#narrow/sender/");

    async function copy_mention(): Promise<void> {
        const current = user();
        if (current !== undefined) {
            await navigator.clipboard.writeText(user_mention_syntax(state, current));
        }
    }

    const has_status = (): boolean =>
        status_text() !== undefined || state.user_status_emoji[props.user_id] !== undefined;
    async function clear_status(): Promise<void> {
        try {
            await actions.update_user_status(cleared_status);
        } catch {
            // The status stays, and the card shows it.
        }
    }

    const invisible = (): boolean => !state.user_settings.presence_enabled;
    async function toggle_invisible(): Promise<void> {
        try {
            await actions.set_presence_enabled(invisible());
        } catch {
            // The setting goes back, and the card shows it.
        }
    }

    // As the web app, the compose box opens to the user, without
    // leaving the view. A view without the box goes to the
    // conversation, whose box opens.
    function start_direct_message(): void {
        const started = compose_controller(state).request({
            kind: "start",
            options: {message_type: "dm", trigger: "user_card", user_ids: [props.user_id]},
        });
        if (!started) {
            window.location.hash = dm_hash();
        }
    }

    async function set_muted(muted: boolean): Promise<void> {
        try {
            await actions.set_user_muted(props.user_id, muted);
        } catch {
            // The card shows the server's state, from its events.
        }
    }

    async function reactivate(): Promise<void> {
        try {
            await actions.reactivate_user(props.user_id);
        } catch {
            // The user stays deactivated, as the server's events say.
        }
    }

    return (
        <Show
            when={user()?.is_deleted === true ? undefined : user()}
            fallback={
                <Show
                    when={user()}
                    fallback={
                        <UnknownUserCard
                            user_id={props.user_id}
                            sent_by_hash={sent_by_hash()}
                            anchor={props.anchor}
                            placement={props.placement}
                            on_close={props.on_close}
                        />
                    }
                >
                    {(deleted_user) => (
                        <DeletedUserCard
                            user={deleted_user()}
                            anchor={props.anchor}
                            placement={props.placement}
                            on_close={props.on_close}
                        />
                    )}
                </Show>
            }
        >
            {(shown_user) => (
                <Popover
                    anchor={props.anchor}
                    placement={props.placement}
                    label={shown_user().full_name}
                    role="dialog"
                    class="user-card"
                    on_close={props.on_close}
                    closes_on_key={(event) =>
                        // As the web app, u closes a card opened from a
                        // message, as it opens the selected message's
                        // sender's card.
                        props.message_id !== undefined &&
                        hotkey_name(event, has_mac_keyboard()) === "U"
                    }
                >
                    <div class="user-card-header">
                        <span class="user-card-avatar-container">
                            <img
                                class={[
                                    "user-card-avatar",
                                    {"user-card-avatar-guest": shown_user().is_guest},
                                ]}
                                src={shown_user().avatar_url ?? `/avatar/${props.user_id}`}
                                alt=""
                            />
                        </span>
                        <div class="user-card-header-text">
                            <div class="user-card-name">
                                {shown_user().full_name}
                                {/* As the web app, the avatar always marks
                                    a guest, and the name only where the
                                    organization asks for it. */}
                                <Show
                                    when={
                                        shown_user().is_guest &&
                                        state.realm.realm_enable_guest_user_indicator
                                    }
                                >
                                    <i class="user-card-guest-indicator">
                                        {$t({defaultMessage: "(guest)"})}
                                    </i>
                                </Show>
                                <Show when={shown_user().is_bot}>
                                    <BotIcon class="user-card-bot-icon" />
                                </Show>
                            </div>
                            <div class="user-card-role">{user_card_role_text(shown_user())}</div>
                        </div>
                    </div>
                    <div class="user-card-meta">
                        <Show
                            when={!state.is_spectator}
                            fallback={
                                <Show when={date_joined_text(shown_user())}>
                                    {(date_joined) => (
                                        <div class="user-card-meta-row user-card-date-joined">
                                            {$t(
                                                {defaultMessage: "Joined {date_joined}"},
                                                {date_joined: date_joined()},
                                            )}
                                        </div>
                                    )}
                                </Show>
                            }
                        >
                            <Show
                                when={status_text() !== undefined || status_emoji() !== undefined}
                            >
                                <div class="user-card-meta-row user-card-status">
                                    <Show when={status_emoji()}>
                                        {(emoji) => (
                                            <span class="user-card-status-emoji" aria-hidden="true">
                                                {emoji()}
                                            </span>
                                        )}
                                    </Show>
                                    <Show
                                        when={status_text()}
                                        fallback={
                                            <Show when={is_me()}>
                                                <i class="user-card-meta-text user-card-no-status-text">
                                                    {$t({defaultMessage: "No status text"})}
                                                </i>
                                            </Show>
                                        }
                                    >
                                        {(text) => (
                                            <span class="user-card-meta-text">{text()}</span>
                                        )}
                                    </Show>
                                    {/* As the web app, the user's own card
                                    clears their status. */}
                                    <Show when={is_me()}>
                                        <button
                                            type="button"
                                            class="user-card-clear-status"
                                            aria-label={$t({defaultMessage: "Clear status"})}
                                            data-tooltip={$t({defaultMessage: "Clear your status"})}
                                            onClick={() => {
                                                void clear_status();
                                            }}
                                        >
                                            <DismissIcon class="user-card-clear-status-icon" />
                                        </button>
                                    </Show>
                                </div>
                            </Show>
                            <Show
                                when={shown_user().is_active}
                                fallback={
                                    <div class="user-card-meta-row user-card-deactivated">
                                        {shown_user().is_bot
                                            ? $t({defaultMessage: "This bot has been deactivated."})
                                            : $t({
                                                  defaultMessage: "This user has been deactivated.",
                                              })}
                                    </div>
                                }
                            >
                                <Show when={!shown_user().is_bot && !shown_user().is_imported_stub}>
                                    <div class="user-card-meta-row user-card-last-seen">
                                        <span
                                            class={[
                                                "user-card-presence-dot",
                                                `user-card-presence-dot-${status()}`,
                                            ]}
                                            aria-hidden="true"
                                        />
                                        <span class="user-card-meta-text">
                                            {presence_loading()
                                                ? $t({defaultMessage: "Loading…"})
                                                : last_seen_status(state, props.user_id, now())}
                                        </span>
                                    </div>
                                </Show>
                                <Show
                                    when={user_local_time(
                                        shown_user(),
                                        now(),
                                        state.user_settings.twenty_four_hour_time,
                                    )}
                                >
                                    {(time) => (
                                        <div class="user-card-meta-row user-card-local-time">
                                            <ClockIcon class="user-card-meta-icon" />
                                            <span class="user-card-meta-text">
                                                {$t(
                                                    {defaultMessage: "{user_time} local time"},
                                                    {user_time: time()},
                                                )}
                                            </span>
                                        </div>
                                    )}
                                </Show>
                                <Show when={!shown_user().is_bot && shown_user().is_imported_stub}>
                                    <div class="user-card-meta-row user-card-imported-stub">
                                        {$t({
                                            defaultMessage:
                                                "This user has not activated their imported account.",
                                        })}
                                    </div>
                                </Show>
                                <Show when={shown_user().delivery_email}>
                                    {(email) => <UserCardEmail email={email()} />}
                                </Show>
                            </Show>
                            <Show when={bot_owner()}>
                                {(owner) => (
                                    <div class="user-card-meta-row user-card-bot-owner">
                                        <span class="user-card-bot-owner-label">
                                            {$t({defaultMessage: "Bot owner"})}
                                        </span>
                                        <button
                                            type="button"
                                            class="user-card-user-chip"
                                            onClick={() => {
                                                replace_popover({
                                                    kind: "user_card",
                                                    user_id: owner().user_id,
                                                    anchor: props.anchor,
                                                    placement: props.placement,
                                                });
                                            }}
                                        >
                                            <img
                                                class="user-card-user-chip-avatar"
                                                src={
                                                    owner().avatar_url ??
                                                    `/avatar/${owner().user_id}`
                                                }
                                                alt=""
                                            />
                                            <span dir="auto" class="user-card-user-chip-name">
                                                {owner().full_name}
                                            </span>
                                        </button>
                                    </div>
                                )}
                            </Show>
                        </Show>
                        <For each={profile_summary_fields(state, shown_user())}>
                            {(field) => (
                                <div class="user-card-meta-row user-card-profile-field">
                                    <span dir="auto" class="user-card-profile-field-name">
                                        {field.name}
                                    </span>
                                    <Show
                                        when={field.url}
                                        fallback={
                                            <span class="user-card-meta-text">{field.text}</span>
                                        }
                                    >
                                        {(url) => (
                                            <>
                                                <a
                                                    class="user-card-meta-text user-card-profile-link"
                                                    href={url()}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                >
                                                    {field.text}
                                                </a>
                                                <Show when={field.type === profile_field_types.url}>
                                                    <UserCardCopyButton
                                                        text={url()}
                                                        label={$t({defaultMessage: "Copy URL"})}
                                                    />
                                                </Show>
                                            </>
                                        )}
                                    </Show>
                                </div>
                            )}
                        </For>
                    </div>
                    <div
                        ref={(element) => {
                            actions_element = element;
                        }}
                        class="user-card-actions"
                        role="menu"
                        aria-label={$t({defaultMessage: "User actions"})}
                    >
                        <Switch>
                            <Match when={view() === "menu"}>
                                {/* As user_card_popover_custom_fields.hbs:
                                    long text fields are only named, and
                                    open the full profile. */}
                                <For each={profile_long_text_fields(state, shown_user())}>
                                    {(field) => (
                                        <PopoverMenuItem
                                            icon={<IdCardIcon class="popover-menu-item-icon" />}
                                            label={field.name}
                                            href={user_profile_hash(props.user_id)}
                                        />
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
                                        href={user_profile_hash(props.user_id)}
                                    />
                                    <Show
                                        when={
                                            !is_me() &&
                                            shown_user().is_active &&
                                            can_direct_message(state, shown_user())
                                        }
                                    >
                                        <PopoverMenuItem
                                            icon={
                                                <SendDirectMessageIcon class="popover-menu-item-icon" />
                                            }
                                            label={$t({defaultMessage: "Send direct message"})}
                                            hotkey={is_sender_card() ? "Shift R" : undefined}
                                            on_click={start_direct_message}
                                        />
                                    </Show>
                                    <Show when={!is_me()}>
                                        <Show
                                            when={message()}
                                            fallback={
                                                <PopoverMenuItem
                                                    icon={
                                                        <AtSignIcon class="popover-menu-item-icon" />
                                                    }
                                                    label={$t({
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
                                                    icon={
                                                        <AtSignIcon class="popover-menu-item-icon" />
                                                    }
                                                    label={
                                                        shown_user().is_bot
                                                            ? $t({
                                                                  defaultMessage:
                                                                      "Reply mentioning bot",
                                                              })
                                                            : $t({
                                                                  defaultMessage:
                                                                      "Reply mentioning user",
                                                              })
                                                    }
                                                    hotkey={is_sender_card() ? "@" : undefined}
                                                    on_click={() => {
                                                        reply_mentioning({
                                                            message: shown_message(),
                                                            mention: user_mention_syntax(
                                                                state,
                                                                shown_user(),
                                                            ),
                                                            state,
                                                            compose: compose_controller(state),
                                                        });
                                                    }}
                                                />
                                            )}
                                        </Show>
                                    </Show>
                                    <Show when={is_me()}>
                                        <PopoverMenuItem
                                            icon={<WrenchIcon class="popover-menu-item-icon" />}
                                            label={$t({defaultMessage: "Edit your profile"})}
                                            href="#settings/profile"
                                        />
                                        <PopoverMenuItem
                                            icon={<SmileIcon class="popover-menu-item-icon" />}
                                            label={
                                                has_status()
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
                                    href={sent_by_hash()}
                                />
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
                                            shown_user().is_bot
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
                                            shown_user().is_bot
                                                ? $t({defaultMessage: "Manage this bot"})
                                                : $t({defaultMessage: "Manage this user"})
                                        }
                                        on_click={() => {
                                            open_user_profile(props.user_id, "manage");
                                        }}
                                    />
                                    <Show when={!shown_user().is_active}>
                                        <PopoverMenuItem
                                            icon={<UserPlusIcon class="popover-menu-item-icon" />}
                                            label={
                                                shown_user().is_bot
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
                                <UserCardConfirm
                                    question={$t(
                                        {defaultMessage: "Reactivate {name}"},
                                        {name: shown_user().full_name},
                                    )}
                                    text={reactivation_text(state, shown_user())}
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
                                <UserCardConfirm
                                    question={$t({defaultMessage: "Mute user"})}
                                    text={$t(
                                        {
                                            defaultMessage:
                                                "Are you sure you want to mute {user_name}? Messages sent by muted users will never trigger notifications, will be marked as read, and will be hidden.",
                                        },
                                        {user_name: shown_user().full_name},
                                    )}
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
                </Popover>
            )}
        </Show>
    );
}
