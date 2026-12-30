// What a message feed lets the user do to its messages: the selected
// message, which keyboard shortcuts act on, and the message actions
// of zulip/zulip's web/src/message_actions_popover.ts,
// starred_messages_ui.ts, reactions.ts, message_edit.ts and
// unread_ops.ts (Apache-2.0). Each feed has its own controller,
// which its rows and popovers share through a context.

import type {Accessor} from "solid-js";
import {createContext, createSignal, useContext} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {is_edit_conflict} from "../api/messages.ts";
import type {QuoteOptions} from "../compose/compose_reply.ts";
import {forward_messages, quote_messages, reply_options} from "../compose/compose_reply.ts";
import {compose_controller} from "../compose/compose_state.ts";
import {copy_conversation_link} from "../copy_conversation_link.ts";
import {is_typing_target} from "../hotkeys/hotkey_dispatcher.ts";
import {hotkey_feedback} from "../hotkeys/hotkey_feedback.ts";
import {$t} from "../i18n.ts";
import {is_keyboard_used} from "../keyboard_used.ts";
import {asked_to_log_in} from "../login/login_prompt.ts";
import type {FeedSelection} from "../message_feed/message_selection.ts";
import type {RevealedMessages} from "../message_feed/muted_messages.tsx";
import {message_url} from "../message_link.ts";
import {is_conversation_view} from "../narrow_place.ts";
import type {Narrow} from "../narrow_url.ts";
import {is_sheet_mode} from "../popovers/popover_sheet.ts";
import {format_send_at_time} from "../scheduled_messages/scheduled_messages_data.ts";
import {can_mark_as_unread, is_content_editable} from "../state/message_permissions.ts";
import {narrow_key} from "../state/narrow_key.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppActions, AppState, Message, MessageRecipient, Reaction} from "../state/types.ts";

import {suggest_delete_uploads} from "./detached_uploads_dialog.tsx";
import {forward_to} from "./forward_message.ts";
import {can_toggle_link_previews} from "./link_previews.ts";
import type {EditMode} from "./message_edits.ts";
import {message_edits} from "./message_edits.ts";
import type {QuoteTarget} from "./quote_selection.ts";

// The thumbs up emoji of the + shortcut.
const thumbs_up = {
    emoji_name: "+1",
    emoji_code: "1f44d",
    reaction_type: "unicode_emoji",
} as const;

// As the web app's unread_ops: marking more messages than this as
// unread in a view of several conversations asks first.
const MIN_MARK_AS_UNREAD_COUNT_KNOWN = 50;
const MIN_MARK_AS_UNREAD_COUNT_LOWER_BOUND = 10;
const UNREAD_COUNT_STEP_SIZE = 25;

// What the message actions menu shows: its items, a question to
// confirm before deleting the message or marking many messages as
// unread, or the times to be reminded of the message at.
export type MenuView =
    // With shows_readers, the names of who has read the message are
    // open beside their item, or on a phone below it.
    | {kind: "items"; shows_readers?: boolean}
    | {kind: "remind"}
    | {kind: "confirm_delete"}
    | {kind: "confirm_unread"; count: string | undefined};

// A place in the window, as a mouse event's clientX and clientY.
export type MenuPoint = {x: number; y: number};

export type MessageActions = {
    narrow: Narrow;
    // The feed's selected message, which keyboard shortcuts act on.
    selected_id: Accessor<number | undefined>;
    select: (message_id: number) => void;

    // The message whose controls a tap on a touch screen showed, which
    // has no hover to show them.
    touch_controls_id: Accessor<number | undefined>;
    // A tap on a message shows its controls, and hides them again.
    toggle_touch_controls: (message_id: number) => void;

    // How the message's editor is open, if it is. Reactive.
    edit_mode: (message_id: number) => EditMode | undefined;
    // Opens the message's editor, or its source where the user may
    // not edit it.
    start_edit: (message_id: number) => void;
    stop_edit: (message_id: number) => void;
    // Saves an edit. Where the message shows the edit at once, this
    // returns at once, so that the editor closes; if the edit then
    // fails, the editor opens again with the edited text and the
    // error, as in the web app. Otherwise it returns once the server
    // has the edit, or throws its error.
    // Saves an edit made from the Markdown prev_content.
    save_edit: (message_id: number, content: string, prev_content?: string) => Promise<void>;

    // Whether the user opened a message's menu, reaction picker or
    // editor with one of its controls, or from the page with a hotkey.
    set_opened_from: (opener: "control" | "page") => void;
    // Gives the focus back to the message's control once that closes.
    // What a hotkey opened gives it back to the page instead, as in
    // the web app, so that Enter goes on to reply.
    return_focus: (control: HTMLElement | null | undefined) => void;

    // The open menu, by the control it opened from, if any, or where
    // the mouse was.
    menu: Accessor<
        | {
              message_id: number;
              view: MenuView;
              anchor: HTMLElement | undefined;
              point?: MenuPoint;
          }
        | undefined
    >;
    toggle_menu: (message_id: number, anchor?: HTMLElement) => void;
    // Opens the menu where the mouse is, as a right-click does.
    open_menu_at: (message_id: number, point: MenuPoint) => void;
    set_menu_view: (view: MenuView) => void;
    close_menu: () => void;

    reaction_picker: Accessor<{message_id: number; anchor: HTMLElement | undefined} | undefined>;
    toggle_reaction_picker: (message_id: number, anchor?: HTMLElement) => void;
    close_reaction_picker: () => void;

    moving: Accessor<number | undefined>;
    start_move: (message_id: number) => void;
    stop_move: () => void;

    // Opens the menu with who has read the message, as Shift+V opens
    // its read receipts in the web app.
    show_readers: (message_id: number) => void;

    reporting: Accessor<number | undefined>;
    start_report: (message_id: number) => void;
    stop_report: () => void;

    // A short note for the user, such as a failure. It stays when the
    // action it tells of also changes the view.
    show_notice: (text: string, kind: "done" | "failed") => void;

    // Whether the feed stopped marking messages as read, after the
    // user marked some as unread, as the web app's prevent_reading.
    reading_prevented: Accessor<boolean>;
    // Lets the feed mark messages as read again, as the web app's
    // resume_reading.
    resume_reading: () => void;

    toggle_starred: (message_id: number) => void;
    can_toggle_link_previews: (message: Message) => boolean;
    toggle_hide_link_previews: (message_id: number) => void;
    toggle_reaction: (message_id: number, reaction: Omit<Reaction, "user_id">) => void;
    react_thumbs_up: (message_id: number) => void;
    // Toggles the user's vote on the message's first reaction.
    upvote_first_reaction: (message_id: number) => void;
    // Opens the compose box to reply to the message, as a click on it
    // does in the web app.
    reply: (message_id: number) => void;
    // Quotes or forwards messages.
    quote: (target: QuoteTarget) => void;
    // Starts a new message quoting these, to choose where it goes.
    forward: (target: QuoteTarget) => void;
    // What the user is choosing a place for, in the sheet of a phone.
    forwarding: Accessor<QuoteOptions | undefined>;
    // Sends it there, or without a place opens it in the message box.
    forward_to: (to: MessageRecipient | undefined) => void;
    stop_forwarding: () => void;
    copy_link: (message_id: number) => void;
    // Marks the message and those after it as unread, asking first
    // where the web app asks.
    mark_as_unread: (message_id: number) => void;
    confirm_mark_as_unread: (message_id: number) => void;
    delete_message: (message_id: number) => void;
    // Schedules a reminder about the message, confirming it in a
    // notice, as the web app's set_message_reminder.
    schedule_reminder: (message_id: number, timestamp: number, note: string) => void;
};

// Why an edit could not be saved, for the user.
export function edit_error_text(error: unknown): string {
    return is_edit_conflict(error)
        ? $t({
              defaultMessage: "Error editing message: Message was edited by another client.",
          })
        : error_text(error, $t({defaultMessage: "Could not save the message."}));
}

export const MessageActionsContext = createContext<MessageActions | null>(null);

// The feed's message actions, or undefined outside a feed.
export function use_message_actions(): MessageActions | undefined {
    return useContext(MessageActionsContext) ?? undefined;
}

// As the web app's mark_as_unread_from_here: whether marking from
// this message asks first, and the count it names. A view of one
// conversation never asks. Otherwise, it asks unless the client
// knows every later message, and they are few.
export function unread_confirmation(
    narrow: Narrow,
    state: Pick<AppState, "narrows" | "unread_message_ids">,
    message_id: number,
): {count: string | undefined} | undefined {
    if (is_conversation_view(narrow)) {
        return undefined;
    }
    const loaded = state.narrows[narrow_key(narrow)];
    const count = (loaded?.message_ids ?? []).filter(
        (id) => id >= message_id && state.unread_message_ids[id] === undefined,
    ).length;
    if (loaded?.found_newest === true) {
        if (count < MIN_MARK_AS_UNREAD_COUNT_KNOWN) {
            return undefined;
        }
        return {count: String(count)};
    }
    if (count < MIN_MARK_AS_UNREAD_COUNT_LOWER_BOUND) {
        return {count: undefined};
    }
    if (count < UNREAD_COUNT_STEP_SIZE) {
        return {count: `${count}+`};
    }
    return {count: `${Math.floor(count / UNREAD_COUNT_STEP_SIZE) * UNREAD_COUNT_STEP_SIZE}+`};
}

// Whether the open menu shows who has read its message.
export function shows_readers(message_actions: MessageActions): boolean {
    const view = message_actions.menu()?.view;
    return view?.kind === "items" && view.shows_readers === true;
}

// Whether one of the dialogs that a feed shows for its messages is open.
export function has_open_dialog(message_actions: MessageActions): boolean {
    return message_actions.moving() !== undefined || message_actions.reporting() !== undefined;
}

export function create_message_actions(options: {
    narrow: Narrow;
    state: AppState;
    actions: AppActions;
    // The feed's selected message, which the feed keeps.
    selection: Pick<FeedSelection, "selected_id" | "set_selected_id" | "read">;
    // The messages from muted users that the feed shows.
    revealed_messages: Pick<RevealedMessages, "is_revealed">;
}): MessageActions {
    const {narrow, state, actions} = options;
    const {selection} = options;
    const edits = message_edits(state);
    const is_in_feed = (message_id: number): boolean =>
        state.narrows[narrow_key(narrow)]?.message_ids.includes(message_id) === true;
    const [menu, set_menu] = createSignal<
        {message_id: number; view: MenuView; anchor: HTMLElement | undefined} | undefined
    >(undefined);
    const [reaction_picker, set_reaction_picker] = createSignal<
        {message_id: number; anchor: HTMLElement | undefined} | undefined
    >(undefined);
    const [touch_controls_id, set_touch_controls_id] = createSignal<number | undefined>(undefined);
    const [forwarding, set_forwarding] = createSignal<QuoteOptions | undefined>(undefined);
    const [moving, set_moving] = createSignal<number | undefined>(undefined);
    const [reporting, set_reporting] = createSignal<number | undefined>(undefined);
    const [reading_prevented, set_reading_prevented] = createSignal(false);

    function show_notice(text: string, kind: "done" | "failed"): void {
        hotkey_feedback(state).show({kind, text});
    }

    // Runs a request, telling the user when it fails.
    function run(request: () => Promise<void>, failure: string): void {
        void (async () => {
            try {
                await request();
            } catch (error) {
                show_notice(error_text(error, failure), "failed");
            }
        })();
    }

    // Where the focus goes back to when a dialog of a message closes,
    // as Zulip's modals return it to what had it before they opened.
    // The message's menu goes away as the dialog opens, so a dialog
    // opened from it returns the focus to the button that opens it.
    let focus_after_dialog: HTMLElement | undefined;
    let opened_from: "control" | "page" = "control";

    function remember_focus(message_id: number): void {
        const focused = document.activeElement;
        if (menu()?.message_id === message_id) {
            if (opened_from === "page") {
                focus_after_dialog = undefined;
                return;
            }
            focus_after_dialog =
                menu()?.anchor ??
                document.querySelector<HTMLElement>(
                    `.message-row[data-message-id="${CSS.escape(String(message_id))}"] .message-control-menu`,
                ) ??
                undefined;
            return;
        }
        focus_after_dialog =
            focused instanceof HTMLElement && focused !== document.body ? focused : undefined;
    }

    function restore_focus(): void {
        const target = focus_after_dialog;
        focus_after_dialog = undefined;
        // After the dialog has gone, with the focus that it had.
        queueMicrotask(() => {
            if (target?.isConnected === true) {
                target.focus();
            }
        });
    }

    // On a phone, the button of the message's menu would come into view
    // after a tap.
    function restore_focus_after_key(): void {
        if (is_keyboard_used()) {
            restore_focus();
        }
    }

    function message_of(message_id: number): Message | undefined {
        const message = state.messages[message_id];
        return message?.is_local_echo === false ? message : undefined;
    }

    function options_to_quote(target: QuoteTarget): QuoteOptions | undefined {
        const [first, ...others] = target.message_ids
            .map((message_id) => message_of(message_id))
            .filter((message) => message !== undefined);
        return first === undefined
            ? undefined
            : {
                  messages: [first, ...others],
                  state,
                  compose: compose_controller(state),
                  get_raw_contents: actions.get_raw_contents,
                  quote_markdown: target.markdown,
              };
    }

    function toggle_reaction(message_id: number, reaction: Omit<Reaction, "user_id">): void {
        if (asked_to_log_in(state)) {
            return;
        }
        run(
            async () => actions.toggle_reaction(message_id, reaction),
            $t({defaultMessage: "Could not update the reaction."}),
        );
    }

    function do_mark_as_unread(message_id: number): void {
        set_reading_prevented(true);
        run(
            async () => actions.mark_as_unread_from(narrow, message_id),
            $t({defaultMessage: "Could not mark the messages as unread."}),
        );
    }

    return {
        narrow,
        selected_id: selection.selected_id,
        select(message_id) {
            selection.set_selected_id(message_id);
        },

        touch_controls_id,
        toggle_touch_controls(message_id) {
            set_touch_controls_id(touch_controls_id() === message_id ? undefined : message_id);
        },

        edit_mode: edits.mode,
        start_edit(message_id) {
            const message = message_of(message_id);
            if (message === undefined) {
                return;
            }
            selection.set_selected_id(message_id);
            if (edits.mode(message_id) !== undefined) {
                document
                    .querySelector<HTMLTextAreaElement>(
                        `.message-row[data-message-id="${CSS.escape(String(message_id))}"] .message-edit-textarea`,
                    )
                    ?.focus();
                return;
            }
            // An edit that could not be saved in time still shows what
            // the user typed.
            const editable =
                is_content_editable(state, message) || edits.typed(message_id) !== undefined;
            edits.start(message_id, editable ? "edit" : "source");
        },
        stop_edit(message_id) {
            edits.stop(message_id);
        },
        async save_edit(message_id, content, prev_content) {
            let echoed = false;
            const saved = actions.edit_message(message_id, content, {
                prev_content,
                on_echo() {
                    echoed = true;
                },
            });
            if (!echoed) {
                suggest_delete_uploads(await saved);
                return;
            }
            void (async () => {
                try {
                    suggest_delete_uploads(await saved);
                } catch (error) {
                    const text = edit_error_text(error);
                    edits.keep_typed(message_id, {
                        content,
                        original: prev_content,
                        error: text,
                    });
                    // The user may be writing something else by now.
                    edits.start(message_id, "edit", {
                        take_focus: !is_typing_target(document.activeElement),
                    });
                    // The user may be in another view by now. The editor
                    // is there when they come back to this message.
                    if (is_in_feed(message_id)) {
                        selection.set_selected_id(message_id);
                    } else {
                        show_notice(text, "failed");
                    }
                }
            })();
        },

        set_opened_from(opener) {
            opened_from = opener;
        },
        return_focus(control) {
            if (opened_from === "control" && control?.isConnected === true) {
                control.focus();
            }
        },

        menu,
        toggle_menu(message_id, anchor) {
            // As can_open_message_actions_menu.
            if (edits.mode(message_id) !== undefined) {
                return;
            }
            if (anchor !== undefined) {
                opened_from = "control";
            }
            set_reaction_picker(undefined);
            if (menu()?.message_id === message_id) {
                set_menu(undefined);
                return;
            }
            selection.set_selected_id(message_id);
            set_menu({message_id, view: {kind: "items"}, anchor});
        },
        open_menu_at(message_id, point) {
            if (edits.mode(message_id) !== undefined) {
                return;
            }
            opened_from = "page";
            set_reaction_picker(undefined);
            selection.set_selected_id(message_id);
            set_menu({message_id, view: {kind: "items"}, anchor: undefined, point});
        },
        set_menu_view(view) {
            const current = menu();
            if (current !== undefined) {
                set_menu({...current, view});
            }
        },
        close_menu() {
            set_menu(undefined);
        },

        reaction_picker,
        toggle_reaction_picker(message_id, anchor) {
            if (anchor !== undefined) {
                opened_from = "control";
            }
            set_menu(undefined);
            if (asked_to_log_in(state)) {
                return;
            }
            if (reaction_picker()?.message_id === message_id) {
                set_reaction_picker(undefined);
                return;
            }
            selection.set_selected_id(message_id);
            set_reaction_picker({message_id, anchor});
        },
        close_reaction_picker() {
            set_reaction_picker(undefined);
        },

        moving,
        start_move(message_id) {
            remember_focus(message_id);
            set_menu(undefined);
            selection.set_selected_id(message_id);
            set_moving(message_id);
        },
        stop_move() {
            set_moving(undefined);
            restore_focus();
        },

        show_readers(message_id) {
            if (asked_to_log_in(state)) {
                return;
            }
            set_reaction_picker(undefined);
            selection.set_selected_id(message_id);
            // Unlike the menu, as in the web app, this also works while
            // the message is being edited.
            if (!state.realm.realm_enable_read_receipts) {
                show_notice(
                    $t({defaultMessage: "Read receipts are disabled for this organization."}),
                    "failed",
                );
                return;
            }
            set_menu({
                message_id,
                view: {kind: "items", shows_readers: true},
                anchor: undefined,
            });
        },

        reporting,
        start_report(message_id) {
            if (asked_to_log_in(state)) {
                return;
            }
            remember_focus(message_id);
            set_menu(undefined);
            set_reporting(message_id);
        },
        stop_report() {
            set_reporting(undefined);
            restore_focus();
        },

        show_notice,
        reading_prevented,
        resume_reading() {
            set_reading_prevented(false);
        },

        toggle_starred(message_id) {
            if (asked_to_log_in(state)) {
                return;
            }
            if (message_of(message_id) === undefined) {
                return;
            }
            run(
                async () => actions.toggle_starred(message_id),
                $t({defaultMessage: "Could not star the message."}),
            );
        },
        can_toggle_link_previews: (message) =>
            can_toggle_link_previews(
                state,
                message,
                options.revealed_messages.is_revealed(message.id),
            ),
        toggle_hide_link_previews(message_id) {
            if (asked_to_log_in(state)) {
                return;
            }
            if (message_of(message_id) === undefined) {
                return;
            }
            set_menu(undefined);
            selection.set_selected_id(message_id);
            run(
                async () => actions.toggle_hide_link_previews(message_id),
                $t({defaultMessage: "Could not change the link previews."}),
            );
        },
        toggle_reaction,
        react_thumbs_up(message_id) {
            toggle_reaction(message_id, thumbs_up);
        },
        upvote_first_reaction(message_id) {
            const first = message_of(message_id)?.reactions[0];
            if (first !== undefined) {
                toggle_reaction(message_id, {
                    emoji_name: first.emoji_name,
                    emoji_code: first.emoji_code,
                    reaction_type: first.reaction_type,
                });
            }
        },
        reply(message_id) {
            const message = message_of(message_id);
            if (message !== undefined) {
                selection.read(message_id);
                compose_controller(state).request({
                    kind: "start",
                    options: reply_options(message, "conversation", state.current_user_id),
                });
            }
        },
        quote(target) {
            if (asked_to_log_in(state)) {
                return;
            }
            const quote_options = options_to_quote(target);
            if (quote_options !== undefined) {
                set_menu(undefined);
                void quote_messages(quote_options);
            }
        },
        forward(target) {
            if (asked_to_log_in(state)) {
                return;
            }
            const quote_options = options_to_quote(target);
            if (quote_options === undefined) {
                return;
            }
            if (is_sheet_mode()) {
                remember_focus(quote_options.messages[0].id);
                set_menu(undefined);
                set_forwarding(quote_options);
            } else {
                set_menu(undefined);
                void forward_messages(quote_options);
            }
        },
        forwarding,
        forward_to(to) {
            const quote_options = forwarding();
            if (quote_options === undefined) {
                return;
            }
            set_forwarding(undefined);
            if (to === undefined) {
                void forward_messages(quote_options);
            } else {
                void forward_to(to, {
                    ...quote_options,
                    actions,
                    on_sending: restore_focus_after_key,
                });
            }
        },
        stop_forwarding() {
            set_forwarding(undefined);
            restore_focus_after_key();
        },
        copy_link(message_id) {
            const message = message_of(message_id);
            if (message === undefined) {
                return;
            }
            set_menu(undefined);
            const url = message_url(message, make_narrow_url_context(state), state.realm.realm_url);
            void (async () => {
                try {
                    await copy_conversation_link(
                        state,
                        url,
                        message.type === "stream"
                            ? {channel_id: message.stream_id, topic: message.topic, message_id}
                            : undefined,
                    );
                    show_notice($t({defaultMessage: "Message link copied!"}), "done");
                } catch {
                    show_notice($t({defaultMessage: "Could not copy the link."}), "failed");
                }
            })();
        },
        mark_as_unread(message_id) {
            if (asked_to_log_in(state)) {
                return;
            }
            const message = message_of(message_id);
            if (message === undefined || !can_mark_as_unread(state, message)) {
                return;
            }
            const confirmation = unread_confirmation(narrow, state, message_id);
            if (confirmation === undefined) {
                set_menu(undefined);
                do_mark_as_unread(message_id);
                return;
            }
            // The question replaces the message's menu, if it is open.
            const current = menu();
            selection.set_selected_id(message_id);
            set_reaction_picker(undefined);
            set_menu({
                message_id,
                view: {kind: "confirm_unread", count: confirmation.count},
                anchor: current?.message_id === message_id ? current.anchor : undefined,
            });
        },
        confirm_mark_as_unread(message_id) {
            set_menu(undefined);
            do_mark_as_unread(message_id);
        },
        delete_message(message_id) {
            set_menu(undefined);
            run(
                async () => actions.delete_message(message_id),
                $t({defaultMessage: "Error deleting message"}),
            );
        },
        schedule_reminder(message_id, timestamp, note) {
            set_menu(undefined);
            run(
                async () => {
                    await actions.create_reminder(message_id, timestamp, note);
                    show_notice(
                        $t(
                            {
                                defaultMessage:
                                    "Your reminder has been scheduled for {translated_time}.",
                            },
                            {
                                translated_time: format_send_at_time(
                                    timestamp,
                                    state.user_settings.twenty_four_hour_time,
                                ),
                            },
                        ),
                        "done",
                    );
                },
                $t({defaultMessage: "Could not schedule the reminder."}),
            );
        },
    };
}
