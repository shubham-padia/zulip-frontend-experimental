import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo, createSignal, useContext} from "solid-js";

import {PersonLabel} from "../controls/person_label.tsx";
import {$t} from "../i18n.ts";
import {DeactivatedIcon, DismissIcon, RetryIcon} from "../icons.tsx";
import {AddReactionButton} from "../message_actions/add_reaction_button.tsx";
import {use_message_actions} from "../message_actions/message_actions.ts";
import {MessageControls, has_short_toolbar} from "../message_actions/message_controls.tsx";
import {MessageEditForm} from "../message_actions/message_edit_form.tsx";
import {ToolbarEmojisContext} from "../message_actions/toolbar_reactions.tsx";
import {is_edited, is_moved} from "../message_edit_history/edit_history.ts";
import {MessageEditNotice} from "../message_edit_history/message_edit_notice.tsx";
import {message_hash} from "../message_link.ts";
import {is_user_muted} from "../muted_users.ts";
import {is_sheet_mode} from "../popovers/popover_sheet.ts";
import {toggle_popover} from "../popovers/popover_state.ts";
import {MessageReminders} from "../reminders/message_reminders.tsx";
import {RenderedContent} from "../rendered_markdown/rendered_content.tsx";
import {use_app} from "../state/app_context.ts";
import {is_in_archived_channel} from "../state/message_permissions.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {Message, User} from "../state/types.ts";
import {is_message_editing} from "../state/typing.ts";
import {LONG_HOVER_DELAY_MS, TooltipHotkeys, create_tooltip} from "../tooltips/tooltip.tsx";
import {UserPicture} from "../user_picture/user_picture.tsx";
import {UserStatusEmoji} from "../user_status/user_status_emoji.tsx";
import {MessageContent} from "../widgets/message_content.tsx";

import {CondensedContent} from "./condensed_content.tsx";
import {mention_kind} from "./mention_kind.ts";
import {MessageEditingIndicator} from "./message_editing_indicator.tsx";
import {MessageReactions} from "./message_reactions.tsx";
import {HiddenMessageNotice, MutedSenderAvatar, RehideMessageButton} from "./muted_messages.tsx";
import type {RevealedMessages} from "./muted_messages.tsx";
import {group_reactions} from "./reaction_groups.ts";
import {ReactionsLeadEmoji, ReactionsLeadText} from "./reactions_lead.tsx";
import {SendingNotice} from "./sending_notice.tsx";
import {format_exact_time, format_message_time, format_short_message_time} from "./time_format.ts";

import "./message_row.css";

// As Zulip's people.small_avatar_url: without an avatar URL, the
// server's /avatar/{user_id} redirects to the user's avatar.
export function avatar_url(message: Message, sender: User | undefined): string {
    return message.avatar_url ?? sender?.avatar_url ?? `/avatar/${message.sender_id}`;
}

// As Zulip's _maybe_get_me_message: the HTML of a /me message
// without "/me " and the first paragraph's tags, so that its first
// line follows the sender's name.
export function status_message_content(content: string): string | undefined {
    const prefix = "<p>/me ";
    const end = content.indexOf("</p>");
    if (!content.startsWith(prefix) || end === -1) {
        return undefined;
    }
    return content.slice(prefix.length, end) + content.slice(end + "</p>".length);
}

// As Zulip's message_controls_failed_msg.hbs: a message that failed
// to send can be sent again or dismissed.
function FailedMessageControls(props: {message_id: number}): JSX.Element {
    const {actions} = use_app();
    async function retry(): Promise<void> {
        try {
            await actions.resend_message(props.message_id);
        } catch {
            // The message shows as failed again.
        }
    }
    return (
        <div class="message-failed-controls">
            <button
                type="button"
                class="message-failed-button message-retry-button"
                data-tooltip={$t({defaultMessage: "Retry"})}
                onClick={() => {
                    void retry();
                }}
            >
                <RetryIcon class="message-failed-icon" />
                {$t({defaultMessage: "Retry"})}
            </button>
            <button
                type="button"
                class="message-failed-button message-dismiss-button"
                data-tooltip={$t({defaultMessage: "Dismiss failed message"})}
                data-tooltip-note={$t({
                    defaultMessage: "This content remains saved in your drafts.",
                })}
                onClick={() => {
                    actions.dismiss_failed_message(props.message_id);
                }}
            >
                <DismissIcon class="message-failed-icon" />
                {$t({defaultMessage: "Dismiss"})}
            </button>
        </div>
    );
}

// As Zulip's message_body.hbs, the time links to the message, once the
// server has it. Zulip's tooltip with the full time shows only then
// too.
function MessageTime(props: {
    message: Message;
    // Without "AM" or "PM", to fit beside a message that follows
    // another of the same sender.
    short?: boolean;
}): JSX.Element {
    const {state} = use_app();
    const time = (short: boolean): string =>
        (short ? format_short_message_time : format_message_time)(
            props.message.timestamp,
            state.user_settings.twenty_four_hour_time,
        );
    return (
        <a
            class="message-time"
            href={
                props.message.is_local_echo
                    ? undefined
                    : message_hash(props.message, make_narrow_url_context(state))
            }
            aria-label={props.short === true ? time(false) : undefined}
            data-tooltip={
                props.message.is_local_echo
                    ? undefined
                    : format_exact_time(
                          props.message.timestamp,
                          state.user_settings.twenty_four_hour_time,
                      )
            }
        >
            <time datetime={new Date(props.message.timestamp * 1000).toISOString()}>
                {time(props.short === true)}
            </time>
        </a>
    );
}

export function MessageRow(props: {
    message: Message;
    // Whether this message starts a sender run, and so shows the
    // sender's avatar, name and the time.
    include_sender: boolean;
    // Whether who reacted comes first, in place of the sender, who is
    // the user in all messages of the Reactions view.
    reactions_first?: boolean;
    // Whether this is the feed's selected message.
    selected?: boolean;
    // For a search, the content with the server's highlights of the
    // matches.
    match_content?: string | undefined;
    // The messages from muted users the user revealed in the feed.
    revealed_messages?: RevealedMessages;
    ref?: (element: HTMLDivElement) => void;
}): JSX.Element {
    const {state} = use_app();
    const sender = createMemo(() => state.users[props.message.sender_id]);
    // As Zulip's message_list_view: a muted sender's message is
    // hidden, with no name, avatar or reactions, until
    // revealed. A revealed message always shows its sender.
    const sender_muted = createMemo(() => is_user_muted(state, props.message.sender_id));
    const is_revealed = createMemo(
        () => sender_muted() && props.revealed_messages?.is_revealed(props.message.id) === true,
    );
    const is_hidden = createMemo(() => sender_muted() && !is_revealed());
    // As in Zulip, a hidden message does not show that it mentions the
    // user.
    const mention = createMemo(() =>
        is_hidden() ? undefined : mention_kind(props.message, state),
    );
    // A /me message is a sentence that starts with the sender's name, and
    // the names of emoji, for users who chose text, need the pills.
    const reactions_first = createMemo(
        () =>
            props.reactions_first === true &&
            props.message.reactions.length > 0 &&
            !props.message.is_me_message &&
            state.user_settings.emojiset !== "text",
    );
    const include_sender = (): boolean =>
        !reactions_first() && (props.include_sender || is_revealed());
    // The emoji of a single pill is shown already.
    const shows_pills = createMemo(
        () => !reactions_first() || group_reactions(props.message.reactions).length > 1,
    );
    // As the web app's edited_notice.hbs, edited, moved or saving an
    // edit.
    const is_modified = createMemo(
        () =>
            !is_hidden() &&
            (is_edited(props.message) ||
                is_moved(props.message) ||
                props.message.pending_edit !== undefined),
    );
    // As Zulip's typing_events.render_message_editing_typing: while
    // another user edits the message, dots replace its edited notice.
    const being_edited = createMemo(
        () => !is_hidden() && is_message_editing(state, props.message.id),
    );
    const has_edit_notice = (): boolean => is_modified() || being_edited();
    const edit_notice = (): JSX.Element => (
        <Show when={being_edited()} fallback={<MessageEditNotice message={props.message} />}>
            <MessageEditingIndicator />
        </Show>
    );
    const is_sending = (): boolean =>
        props.message.is_local_echo && props.message.failed_request !== true;
    const status_message = createMemo(() =>
        props.message.is_me_message && !is_hidden()
            ? status_message_content(props.message.content)
            : undefined,
    );
    // As in Zulip, the sender's avatar and name open their user card.
    const open_sender_card = (event: Event & {currentTarget: HTMLElement}): void => {
        toggle_popover({
            kind: "user_card",
            user_id: props.message.sender_id,
            message_id: props.message.id,
            anchor: event.currentTarget,
            placement: "bottom-start",
        });
    };
    // As Zulip's view_user_card_tooltip, with the U shortcut.
    const card_tooltip = create_tooltip({placement: "top", delay_ms: LONG_HOVER_DELAY_MS});
    const message_actions = use_message_actions();
    // On a phone, they are sheets with what the controls offer, so the
    // controls stay hidden behind them.
    const popover_open = (): boolean =>
        !is_sheet_mode() &&
        (message_actions?.menu()?.message_id === props.message.id ||
            message_actions?.reaction_picker()?.message_id === props.message.id);
    const editing = createMemo(() => message_actions?.edit_mode(props.message.id));
    // Whether the toolbar has shown.
    const toolbar_emojis = useContext(ToolbarEmojisContext);
    const [was_used, set_was_used] = createSignal(false);
    const note_use = (): void => {
        if (!has_short_toolbar()) {
            set_was_used(true);
        }
    };
    createEffect(
        () => props.selected === true && toolbar_emojis?.selects_with_keys() === true,
        (shows_toolbar) => {
            if (shows_toolbar) {
                note_use();
            }
        },
    );
    const [just_edited, set_just_edited] = createSignal(false);
    createEffect(
        () => props.message.last_edit_timestamp,
        () => {
            set_just_edited(true);
        },
        {defer: true},
    );

    return (
        <div
            ref={props.ref}
            class={[
                "message-row",
                {
                    "message-row-includes-sender": include_sender() || reactions_first(),
                    "message-row-reactions-first": reactions_first(),
                    "message-row-muted-sender": is_hidden(),
                    "message-row-selected": props.selected === true,
                    "message-row-direct-mention": mention() === "direct",
                    "message-row-group-mention": mention() === "group",
                    "message-row-local-echo": props.message.is_local_echo,
                    "message-row-sending": is_sending(),
                    "message-row-unread": state.unread_message_ids[props.message.id] !== undefined,
                    "message-row-failed": props.message.failed_request === true,
                    "message-row-just-edited": just_edited(),
                    "message-row-status": status_message() !== undefined,
                    "message-row-popover-open": popover_open(),
                    "message-row-touch-controls":
                        message_actions?.touch_controls_id() === props.message.id,
                },
            ]}
            role="listitem"
            data-message-id={props.message.id}
            onAnimationEnd={(event) => {
                if (event.animationName === "message-just-edited") {
                    set_just_edited(false);
                }
            }}
            // A focus inside a message selects it, for the keyboard
            // shortcuts; the feed selects a clicked message.
            onPointerEnter={note_use}
            onFocusIn={() => {
                note_use();
                message_actions?.select(props.message.id);
            }}
        >
            <Show
                when={include_sender()}
                fallback={
                    <Show
                        when={reactions_first()}
                        fallback={
                            <span class="message-left-column">
                                <MessageTime message={props.message} short />
                                <Show when={is_sending()}>
                                    <SendingNotice short />
                                </Show>
                                <Show when={has_edit_notice()}>{edit_notice()}</Show>
                            </span>
                        }
                    >
                        <ReactionsLeadEmoji message={props.message} />
                        <span class="message-sender">
                            <ReactionsLeadText message={props.message} />
                            <Show when={has_edit_notice()}>{edit_notice()}</Show>
                        </span>
                        <MessageTime message={props.message} />
                    </Show>
                }
            >
                <Show
                    when={!is_hidden()}
                    fallback={
                        <MutedSenderAvatar
                            class="message-avatar user-card-trigger"
                            on_click={open_sender_card}
                        />
                    }
                >
                    <UserPicture
                        {...card_tooltip.anchor_props}
                        class={[
                            "message-avatar user-card-trigger",
                            // As Zulip's inline_profile_picture.deactivated.
                            {"message-avatar-deactivated": sender()?.is_active === false},
                        ]}
                        onClick={open_sender_card}
                        user_id={props.message.sender_id}
                        url={props.message.avatar_url ?? undefined}
                        loading="lazy"
                        width="36"
                        height="36"
                    />
                    {/* As Zulip's deactivated-user-icon, a badge on
                        the faded picture. */}
                    <Show when={sender()?.is_active === false}>
                        <span
                            class="message-avatar-deactivated-badge"
                            role="img"
                            aria-label={$t({defaultMessage: "This user has been deactivated."})}
                        >
                            <DeactivatedIcon class="message-avatar-deactivated-icon" />
                        </span>
                    </Show>
                </Show>
                <span class="message-sender">
                    {/* As Zulip's sender_name, a button that the
                        keyboard reaches too. */}
                    <span
                        dir="auto"
                        {...card_tooltip.anchor_props}
                        class={[
                            "message-sender-name user-card-trigger",
                            {"message-sender-name-muted": is_hidden()},
                        ]}
                        role="button"
                        tabindex="0"
                        aria-describedby={card_tooltip.described_by()}
                        onClick={open_sender_card}
                        onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                card_tooltip.hide();
                                open_sender_card(event);
                            }
                        }}
                    >
                        {is_hidden()
                            ? $t({defaultMessage: "Muted user"})
                            : (sender()?.full_name ?? props.message.sender_full_name)}
                    </span>
                    <card_tooltip.Tooltip>
                        {() => (
                            <>
                                {sender()?.is_bot === true
                                    ? $t({defaultMessage: "View bot card"})
                                    : $t({defaultMessage: "View user card"})}
                                <TooltipHotkeys keys={["U"]} />
                            </>
                        )}
                    </card_tooltip.Tooltip>
                    <PersonLabel
                        person={{
                            is_guest: sender()?.is_guest === true,
                            is_bot: sender()?.is_bot === true && !is_hidden(),
                        }}
                    />
                    <Show when={status_message() === undefined}>
                        <UserStatusEmoji user_id={props.message.sender_id} />
                    </Show>
                    <Show when={status_message()}>
                        {(content) => (
                            <RenderedContent
                                message={props.message}
                                content={content()}
                                class="message-status-text"
                            />
                        )}
                    </Show>
                    <Show when={has_edit_notice()}>{edit_notice()}</Show>
                </span>
                <MessageTime message={props.message} />
                <Show when={is_sending()}>
                    <SendingNotice />
                </Show>
            </Show>
            {/* As Zulip, a message being edited has no controls. */}
            <Show
                when={
                    props.message.is_local_echo || editing() !== undefined
                        ? undefined
                        : message_actions
                }
            >
                {(actions) => (
                    <MessageControls
                        message={props.message}
                        message_actions={actions()}
                        was_used={was_used()}
                    />
                )}
            </Show>
            <div
                class={[
                    "message-body",
                    {"message-hide-link-previews": props.message.hide_link_previews},
                ]}
            >
                <Show
                    when={editing() !== undefined && message_actions}
                    fallback={
                        <Show
                            when={!is_hidden()}
                            fallback={
                                <HiddenMessageNotice
                                    on_reveal={() =>
                                        props.revealed_messages?.reveal(props.message.id)
                                    }
                                />
                            }
                        >
                            <Show when={status_message() === undefined}>
                                <CondensedContent message={props.message}>
                                    <MessageContent
                                        message={props.message}
                                        content={props.match_content}
                                    />
                                </CondensedContent>
                            </Show>
                            <Show when={is_revealed()}>
                                <RehideMessageButton
                                    on_hide={() => props.revealed_messages?.hide(props.message.id)}
                                />
                            </Show>
                        </Show>
                    }
                >
                    {(actions) => (
                        <MessageEditForm
                            message_id={props.message.id}
                            mode={editing() ?? "edit"}
                            message_actions={actions()}
                        />
                    )}
                </Show>
                <div class="message-reactions-row">
                    <Show when={shows_pills()}>
                        <MessageReactions message={props.message} />
                    </Show>
                    {/* As in Zulip, a message with reactions offers
                        adding one after them, except in archived
                        channels. */}
                    <Show
                        when={
                            props.message.reactions.length > 0 &&
                            shows_pills() &&
                            !props.message.is_local_echo &&
                            !is_in_archived_channel(state, props.message)
                                ? message_actions
                                : undefined
                        }
                    >
                        {(actions) => (
                            <AddReactionButton
                                message={props.message}
                                message_actions={actions()}
                            />
                        )}
                    </Show>
                </div>
                <MessageReminders message_id={props.message.id} />
                <Show when={props.message.failed_request === true}>
                    <FailedMessageControls message_id={props.message.id} />
                </Show>
            </div>
        </div>
    );
}
