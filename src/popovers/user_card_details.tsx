// What the user card says of the user: status, last seen, local time,
// email, a bot's owner, and custom profile fields.

import "./user_card.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, onSettled, untrack} from "solid-js";

import {create_clock} from "../clock.ts";
import {CopyButton} from "../controls/copy_button.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {ExternalAccountIcon} from "../external_accounts/external_account_icon.tsx";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {ClockIcon, DismissIcon, MailIcon} from "../icons.tsx";
import {RenderedText} from "../rendered_markdown/rendered_text.tsx";
import {use_app} from "../state/app_context.ts";
import {presence_status} from "../state/presence.ts";
import type {User} from "../state/types.ts";
import {date_joined_text} from "../user_profile/user_profile_data.ts";
import {has_user_status} from "../user_status/status_emoji.ts";
import {cleared_status} from "../user_status/user_status_data.ts";
import {UserStatusEmoji} from "../user_status/user_status_emoji.tsx";

import type {ProfileFieldValue} from "./user_card_data.ts";
import {
    last_seen_status,
    needs_presence_fetch,
    profile_field_types,
    profile_summary_fields,
    user_local_time,
} from "./user_card_data.ts";

// How often the card's local time and "Active ... ago" refresh while
// it is open.
const CLOCK_INTERVAL_MS = 30_000;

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
                <CopyButton
                    size="small"
                    class="user-card-copy-button"
                    text={props.email}
                    label={$t({defaultMessage: "Copy email"})}
                />
            </Show>
        </div>
    );
}

// The value of a custom profile field, as
// user_card_popover_custom_fields.hbs.
function UserCardFieldValue(props: {field: ProfileFieldValue}): JSX.Element {
    return (
        <Show
            when={props.field.url}
            fallback={
                <Show
                    when={props.field.rendered_value}
                    fallback={
                        <>
                            <span class="user-card-meta-text">
                                <ExternalAccountIcon subtype={props.field.site} />
                                {props.field.text}
                            </span>
                            <Show when={props.field.type === profile_field_types.external_account}>
                                <CopyButton
                                    size="small"
                                    class="user-card-copy-button"
                                    text={props.field.text}
                                    label={$t({defaultMessage: "Copy value"})}
                                />
                            </Show>
                        </>
                    }
                >
                    {(html) => <RenderedText html={html()} class="user-card-meta-text" />}
                </Show>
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
                        <ExternalAccountIcon subtype={props.field.site} />
                        {props.field.text}
                    </a>
                    <Show when={props.field.type === profile_field_types.url}>
                        <CopyButton
                            size="small"
                            class="user-card-copy-button"
                            text={url()}
                            label={$t({defaultMessage: "Copy URL"})}
                        />
                    </Show>
                </>
            )}
        </Show>
    );
}

export function UserCardDetails(props: {
    user: User;
    // Shows another user's card in place of this one.
    on_show_user: (user_id: number) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const {now, update: update_now} = create_clock(CLOCK_INTERVAL_MS);

    // As the web app, the card shows "Loading…" while it asks the
    // server when a user the client knows no activity of was last
    // active. Untracked: only opening the card asks.
    const fetches_presence = untrack(() => needs_presence_fetch(state, props.user));
    const [presence_loading, set_presence_loading] = createSignal(fetches_presence);
    async function load_presence(): Promise<void> {
        try {
            await actions.load_user_presence(props.user.user_id);
        } finally {
            // The answer may be of activity after the card opened.
            update_now();
            set_presence_loading(false);
        }
    }
    onSettled(() => {
        if (fetches_presence) {
            void load_presence();
        }
    });

    // As the web app, a system bot shows no owner.
    const bot_owner = createMemo(() => {
        const {is_bot, is_system_bot, bot_owner_id} = props.user;
        return is_bot && !is_system_bot && bot_owner_id !== null
            ? state.users[bot_owner_id]
            : undefined;
    });
    const is_me = (): boolean => props.user.user_id === state.current_user_id;
    const status = createMemo(() => presence_status(state, props.user.user_id));
    const status_text = (): string | undefined => state.user_status_texts[props.user.user_id];
    async function clear_status(): Promise<void> {
        await report_failure(state, actions.update_user_status(cleared_status));
    }

    return (
        <div class="user-card-meta">
            <Show
                when={!state.is_spectator}
                fallback={
                    <Show when={date_joined_text(props.user)}>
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
                <Show when={has_user_status(state, props.user.user_id)}>
                    <div class="user-card-meta-row user-card-status">
                        <UserStatusEmoji user_id={props.user.user_id} />
                        <Show
                            when={status_text()}
                            fallback={
                                <i class="user-card-meta-text user-card-no-status-text">
                                    {$t({defaultMessage: "No status text"})}
                                </i>
                            }
                        >
                            {(text) => <span class="user-card-meta-text">{text()}</span>}
                        </Show>
                        {/* As the web app, the user's own card
                            clears their status. */}
                        <Show when={is_me()}>
                            <IconButton
                                class="user-card-clear-status"
                                label={$t({defaultMessage: "Clear status"})}
                                tooltip={$t({defaultMessage: "Clear your status"})}
                                icon={DismissIcon}
                                size="small"
                                onClick={() => {
                                    void clear_status();
                                }}
                            />
                        </Show>
                    </div>
                </Show>
                <Show
                    when={props.user.is_active}
                    fallback={
                        <div class="user-card-meta-row user-card-deactivated">
                            {props.user.is_bot
                                ? $t({defaultMessage: "This bot has been deactivated."})
                                : $t({
                                      defaultMessage: "This user has been deactivated.",
                                  })}
                        </div>
                    }
                >
                    <Show when={!props.user.is_bot && !props.user.is_imported_stub}>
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
                                    : last_seen_status(state, props.user.user_id, now())}
                            </span>
                        </div>
                    </Show>
                    <Show
                        when={user_local_time(
                            props.user,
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
                    <Show when={!props.user.is_bot && props.user.is_imported_stub}>
                        <div class="user-card-meta-row user-card-imported-stub">
                            {$t({
                                defaultMessage:
                                    "This user has not activated their imported account.",
                            })}
                        </div>
                    </Show>
                    <Show when={props.user.delivery_email}>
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
                                    props.on_show_user(owner().user_id);
                                }}
                            >
                                <img
                                    class="user-card-user-chip-avatar"
                                    src={owner().avatar_url ?? `/avatar/${owner().user_id}`}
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
            <For each={profile_summary_fields(state, props.user)}>
                {(field) => (
                    <div class="user-card-meta-row user-card-profile-field">
                        <span dir="auto" class="user-card-profile-field-name">
                            {field.name}
                        </span>
                        <UserCardFieldValue field={field} />
                    </div>
                )}
            </For>
        </div>
    );
}
