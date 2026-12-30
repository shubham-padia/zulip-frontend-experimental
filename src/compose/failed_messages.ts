// Messages that could not be sent. As zulip/zulip's echo.ts
// (Apache-2.0), such a message stays in its conversation, to send
// again. Its draft keeps it, marked failed_to_send, so that it shows
// there after a reload and in the user's other tabs too, until one of
// them sends or deletes it.

import {createEffect, createSignal, untrack} from "solid-js";

import {announce} from "../a11y/live_announcer.tsx";
import {ApiError} from "../api/client.ts";
import {error_text} from "../api/error_text.ts";
import type {HotkeyFeedback} from "../hotkeys/hotkey_feedback.ts";
import {hotkey_feedback} from "../hotkeys/hotkey_feedback.ts";
import {$t, intl} from "../i18n.ts";
import {get_recipient_names, sorted_other_user_ids} from "../people.ts";
import {find_channel} from "../state/channel_info.ts";
import type {AppActions, AppState, Message, MessageRecipient, SentMessage} from "../state/types.ts";
import {strcmp} from "../util.ts";
import {with_lock} from "../web_lock.ts";

import {recipient_label} from "./compose_call.ts";
import type {Draft} from "./compose_drafts.ts";
import {compose_drafts} from "./compose_drafts.ts";
import {content_to_send} from "./compose_validate.ts";

type App = {state: AppState; actions: AppActions};

// Time for the feed to scroll to the message that failed.
const FEED_SETTLES_MS = 300;

// Much longer than a tab takes from saving a draft to asking for its lock,
// and than what it saved takes to reach the other tabs.
const TABS_SETTLE_MS = 500;

// How long the notice of a message that failed out of sight shows.
const NOTICE_DURATION_MS = 10_000;

// The notices of messages that failed, by draft.
const notices = new Map<string, HotkeyFeedback>();

// What to do with the server's answer, by the draft that is sent.
const sent_listeners = new Map<string, (sent: SentMessage) => void>();

// What the server turned out to have after all, by draft.
const delivered_late = new Map<string, string>();

// The drafts that this tab is sending again.
const resending = new Set<string>();

// Why the server refused messages, by draft, until they are sent again.
const [refusals, set_refusals] = createSignal<ReadonlyMap<string, string>>(new Map(), {
    ownedWrite: true,
});

function set_refusal(draft_id: string, reason: string | undefined): void {
    set_refusals((current) => {
        const changed = new Map(current);
        if (reason === undefined) {
            changed.delete(draft_id);
        } else {
            changed.set(draft_id, reason);
        }
        return changed;
    });
}

// Reactive.
export function refusal_text(draft_id: string): string | undefined {
    return refusals().get(draft_id);
}

async function wait(duration_ms: number): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, duration_ms);
    });
}

export function failed_message_text(): string {
    return $t({defaultMessage: "Not sent. Only you can see this."});
}

export function find_failed_message_card(draft_id: string): HTMLElement | null {
    return document.querySelector(`.failed-message-card[data-draft-id="${CSS.escape(draft_id)}"]`);
}

// The tab that sends a draft has its lock.
function draft_lock_name(draft_id: string): string {
    return `zulip_new_frontend.sending.${draft_id}`;
}

// Tells the user's tabs that this one is sending the draft, so that they
// don't take it for one that a closed tab left.
export function keep_draft_sending(draft_id: string, finished: Promise<unknown>): void {
    void with_lock(draft_lock_name(draft_id), async () => {
        await finished;
    });
}

function hide_notice(state: AppState, draft_id: string): void {
    const notice = notices.get(draft_id);
    if (notice !== undefined) {
        notices.delete(draft_id);
        hotkey_feedback(state).hide(notice);
    }
}

// Lets the user know of a message that failed out of their sight, such
// as one forwarded to another conversation.
function tell_if_out_of_sight(app: App, draft_id: string, error: unknown): void {
    const {state} = app;
    const draft = compose_drafts(state).get(draft_id);
    if (draft?.failed_to_send !== true) {
        return;
    }
    // The part that says so and has the buttons.
    const footer = find_failed_message_card(draft_id)?.querySelector(".failed-message-footer");
    const feed = footer?.closest(".message-feed-list");
    if (footer && feed) {
        const {top, bottom} = footer.getBoundingClientRect();
        const shown = feed.getBoundingClientRect();
        if (top >= shown.top - 1 && bottom <= shown.bottom + 1) {
            return;
        }
    }
    const failure = $t(
        {defaultMessage: "Your message to {recipient} was not sent."},
        {
            recipient:
                draft.kind === "channel"
                    ? recipient_label(draft, state)
                    : intl.formatList(get_recipient_names(draft.user_ids, state)),
        },
    );
    const notice: HotkeyFeedback = {
        kind: "failed",
        // The server's reason follows, if it gave one.
        ...(error instanceof ApiError
            ? {title: failure, text: error_text(error)}
            : {text: failure}),
        // The user may not see the message itself.
        waits: true,
        duration_ms: NOTICE_DURATION_MS,
        action: {
            label: $t({defaultMessage: "Send again"}),
            run() {
                hide_notice(state, draft_id);
                void send_failed_draft(app, draft_id);
            },
        },
    };
    notices.set(draft_id, notice);
    hotkey_feedback(state).show(notice);
}

async function send_draft(
    app: App,
    draft_id: string,
    to: MessageRecipient,
    content: string,
): Promise<void> {
    const {state, actions} = app;
    const drafts = compose_drafts(state);
    set_refusal(draft_id, undefined);
    try {
        await actions.send_message(to, content, {
            draft_id,
            on_start(newest_message_id) {
                const draft = drafts.get(draft_id);
                // An earlier try may have been sent already.
                if (draft !== undefined && draft.is_maybe_sent !== true) {
                    drafts.edit(draft_id, {...draft, sent_after_id: newest_message_id});
                }
            },
            on_failed() {
                const saved = drafts.get(draft_id);
                if (saved === undefined && delivered_late.get(draft_id) === content) {
                    return;
                }
                const draft: Draft = {
                    ...(saved ?? {...to, content, updated_at: Date.now()}),
                    is_sending_saving: false,
                    failed_to_send: true,
                };
                if (saved === undefined) {
                    // The user deleted it, thinking that it was sent.
                    drafts.undelete({[draft_id]: draft});
                } else {
                    drafts.edit(draft_id, draft);
                }
                announce(failed_message_text());
            },
            on_delivered_late() {
                delivered_late.set(draft_id, content);
                hide_notice(state, draft_id);
                const draft = drafts.get(draft_id);
                // The user may have gone on writing.
                if (draft !== undefined && content_to_send(draft.content) === content) {
                    drafts.delete([draft_id]);
                }
            },
            on_sent(sent) {
                sent_listeners.get(draft_id)?.(sent);
            },
        });
    } catch (error) {
        if (error instanceof ApiError) {
            set_refusal(draft_id, error_text(error));
        }
        void (async () => {
            await wait(FEED_SETTLES_MS);
            tell_if_out_of_sight(app, draft_id, error);
        })();
        return;
    }
    sent_listeners.delete(draft_id);
    drafts.delete([draft_id]);
}

// Sends a message, keeping it as a draft until the server has it: as
// the given one, or as a new one.
export async function send_with_draft(
    app: App,
    saved_draft_id: string | undefined,
    to: MessageRecipient,
    content: string,
    // Runs also if the message is sent only later, after it failed.
    on_sent?: (sent: SentMessage) => void,
): Promise<void> {
    const drafts = compose_drafts(app.state);
    const draft: Draft = {...to, content, updated_at: Date.now(), is_sending_saving: true};
    const draft_id = saved_draft_id ?? drafts.add(draft);
    // The draft has the recipient as the user typed it.
    drafts.edit(draft_id, draft);
    if (on_sent !== undefined) {
        sent_listeners.set(draft_id, on_sent);
    }
    const sending = send_draft(app, draft_id, to, content);
    keep_draft_sending(draft_id, sending);
    await sending;
}

// Where the draft's message goes, or undefined while the user can't see
// that conversation.
function recipient_to_show(draft: Draft, state: AppState): MessageRecipient | undefined {
    if (draft.kind === "dm") {
        return draft.user_ids.length === 0
            ? undefined
            : {kind: "dm", user_ids: [...draft.user_ids]};
    }
    const {channel_id, topic} = draft;
    return channel_id === undefined || find_channel(state, channel_id) === undefined
        ? undefined
        : {kind: "channel", channel_id, topic};
}

// Whether the conversation has the message of a draft that a closed tab
// was sending. If not, it may still have been sent: the app may be
// offline, or the message moved.
async function is_known_to_be_sent(app: App, draft: Draft): Promise<boolean> {
    const to = recipient_to_show(draft, app.state);
    if (draft.is_scheduling === true || draft.sent_after_id === undefined || to === undefined) {
        return false;
    }
    try {
        return await app.actions.was_message_sent(
            to,
            content_to_send(draft.content),
            draft.sent_after_id,
        );
    } catch {
        return false;
    }
}

// Sends a failed message again, with what its draft says now, unless
// another tab did so already.
export async function send_failed_draft(app: App, draft_id: string): Promise<void> {
    // A second request would wait, and send it again if the first fails.
    if (resending.has(draft_id)) {
        return;
    }
    resending.add(draft_id);
    const drafts = compose_drafts(app.state);
    try {
        await with_lock(draft_lock_name(draft_id), async () => {
            const draft = drafts.get(draft_id);
            const to = draft === undefined ? undefined : recipient_to_show(draft, app.state);
            if (draft?.failed_to_send !== true || to === undefined) {
                return;
            }
            drafts.edit(draft_id, {...draft, is_sending_saving: true, failed_to_send: false});
            await send_draft(app, draft_id, to, content_to_send(draft.content));
        });
    } finally {
        resending.delete(draft_id);
    }
}

// Deletes a failed message for good, unless the user takes it back at
// once.
export function delete_failed_draft(state: AppState, draft_id: string): void {
    const drafts = compose_drafts(state);
    const draft = drafts.get(draft_id);
    if (draft === undefined) {
        return;
    }
    drafts.delete([draft_id]);
    const feedback = hotkey_feedback(state);
    feedback.show({
        text: $t({defaultMessage: "Message deleted."}),
        action: {
            label: $t({defaultMessage: "Undo"}),
            run() {
                feedback.hide();
                if (delivered_late.get(draft_id) !== content_to_send(draft.content)) {
                    drafts.undelete({[draft_id]: draft});
                }
            },
        },
    });
}

// A topic can move, and another client can give a synced draft other
// recipients.
function is_for_draft(message: Message, draft: Draft, current_user_id: number): boolean {
    if (message.type === "stream") {
        return (
            draft.kind === "channel" &&
            message.stream_id === draft.channel_id &&
            message.topic === draft.topic
        );
    }
    return (
        draft.kind === "dm" &&
        sorted_other_user_ids(message.recipient_ids, current_user_id).join(",") ===
            sorted_other_user_ids(draft.user_ids, current_user_id).join(",")
    );
}

// Shows the drafts that failed to send as messages, and removes the
// messages whose draft was sent, deleted, moved or taken to the message
// box, here or in another tab.
export function use_failed_messages(app: App): void {
    const {state, actions} = app;
    const drafts = compose_drafts(state);
    createEffect(
        () => {
            const failed = new Map(
                Object.entries(drafts.watch_all())
                    .filter(([, draft]) => draft.failed_to_send === true)
                    // Their ids start with the time they were made.
                    .toSorted(([a], [b]) => strcmp(a, b)),
            );
            const outdated: number[] = [];
            for (const message_id of state.local_echo_ids) {
                const message = state.messages[message_id];
                if (message?.draft_id === undefined) {
                    continue;
                }
                const draft = failed.get(message.draft_id);
                if (draft !== undefined && is_for_draft(message, draft, state.current_user_id)) {
                    failed.delete(message.draft_id);
                } else if (message.failed_request === true) {
                    outdated.push(message_id);
                }
            }
            const missing: {draft_id: string; to: MessageRecipient; content: string}[] = [];
            for (const [draft_id, draft] of failed) {
                const to = recipient_to_show(draft, state);
                if (to !== undefined) {
                    missing.push({draft_id, to, content: draft.content});
                }
            }
            return {outdated, missing};
        },
        ({outdated, missing}) => {
            untrack(() => {
                for (const message_id of outdated) {
                    actions.dismiss_failed_message(message_id);
                }
                for (const {draft_id, to, content} of missing) {
                    actions.add_failed_message(to, content, draft_id);
                }
            });
        },
    );

    // A tab that closes or reloads while it sends a message leaves the
    // draft as being sent. The server may have the message or not.
    const waiting = new Set<string>();
    async function take_over_when_left(draft_id: string): Promise<void> {
        // The tab that sends it asks for the lock just after it saves the
        // draft.
        await wait(TABS_SETTLE_MS);
        await with_lock(draft_lock_name(draft_id), async () => {
            // The other tab may have sent it just now.
            if (drafts.get(draft_id)?.is_sending_saving === true) {
                await wait(TABS_SETTLE_MS);
            }
            const left = drafts.get(draft_id);
            const is_sent = left !== undefined && (await is_known_to_be_sent(app, left));
            const draft = drafts.get(draft_id);
            if (draft?.is_sending_saving === true) {
                // The user may have it open in another tab, and write on.
                if (is_sent && draft.content === left?.content) {
                    drafts.delete([draft_id]);
                } else {
                    // One that was to be sent later is an ordinary draft.
                    const was_sending = draft.is_scheduling !== true;
                    drafts.edit(draft_id, {
                        ...draft,
                        is_sending_saving: false,
                        is_scheduling: false,
                        failed_to_send: was_sending,
                        is_maybe_sent: was_sending && !is_sent,
                    });
                }
            }
            waiting.delete(draft_id);
        });
    }
    createEffect(
        () =>
            Object.entries(drafts.watch_all())
                .filter(([, draft]) => draft.is_sending_saving)
                .map(([draft_id]) => draft_id),
        (draft_ids) => {
            for (const draft_id of draft_ids) {
                if (!waiting.has(draft_id)) {
                    waiting.add(draft_id);
                    void take_over_when_left(draft_id);
                }
            }
        },
    );
}
