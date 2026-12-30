// Messages that could not be sent. As zulip/zulip's echo.ts
// (Apache-2.0), such a message stays in its conversation, to send
// again. Its draft keeps it, marked failed_to_send, so that it shows
// there after a reload and in the user's other tabs too, until one of
// them sends or deletes it.

import {createEffect, untrack} from "solid-js";

import {announce} from "../a11y/live_announcer.tsx";
import {restore_draft} from "../drafts/restore_draft.ts";
import {hotkey_feedback} from "../hotkeys/hotkey_feedback.ts";
import {$t} from "../i18n.ts";
import {find_channel} from "../state/channel_info.ts";
import type {AppActions, AppState, Message, MessageRecipient, SentMessage} from "../state/types.ts";
import {with_lock} from "../web_lock.ts";

import type {Draft} from "./compose_drafts.ts";
import {compose_drafts} from "./compose_drafts.ts";
import {content_to_send} from "./compose_validate.ts";

type App = {state: AppState; actions: AppActions};

// Time for the feed to scroll to the message that failed.
const FEED_SETTLES_MS = 300;

// Much longer than a tab takes from saving a draft to asking for its lock.
const LOCK_DELAY_MS = 500;

// What to do with the server's answer, by the draft that is sent.
const sent_listeners = new Map<string, (sent: SentMessage) => void>();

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

// Lets the user know of a message that failed out of their sight, such
// as after they went to another conversation.
function tell_if_out_of_sight(state: AppState, draft_id: string): void {
    const card = find_failed_message_card(draft_id);
    const feed = card?.closest(".message-feed-list");
    if (card !== null && feed !== null && feed !== undefined) {
        const {top, bottom} = card.getBoundingClientRect();
        const shown = feed.getBoundingClientRect();
        if (top < shown.bottom && bottom > shown.top) {
            return;
        }
    }
    const feedback = hotkey_feedback(state);
    feedback.show({
        text: failed_message_text(),
        action: {
            label: $t({defaultMessage: "Restore"}),
            run() {
                feedback.hide();
                restore_draft(state, draft_id, undefined);
            },
        },
    });
}

async function send_draft(
    {state, actions}: App,
    draft_id: string,
    to: MessageRecipient,
    content: string,
): Promise<void> {
    const drafts = compose_drafts(state);
    try {
        await actions.send_message(to, content, {
            draft_id,
            on_failed() {
                const draft: Draft = {
                    ...(drafts.get(draft_id) ?? {...to, content, updated_at: Date.now()}),
                    is_sending_saving: false,
                    failed_to_send: true,
                };
                if (drafts.get(draft_id) === undefined) {
                    // The user deleted it, thinking that it was sent.
                    drafts.undelete({[draft_id]: draft});
                } else {
                    drafts.edit(draft_id, draft);
                }
                announce(failed_message_text());
            },
            on_delivered_late() {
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
    } catch {
        setTimeout(() => {
            tell_if_out_of_sight(state, draft_id);
        }, FEED_SETTLES_MS);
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
    const draft_id =
        saved_draft_id ??
        compose_drafts(app.state).add({
            ...to,
            content,
            updated_at: Date.now(),
            is_sending_saving: true,
        });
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

// Sends a failed message again, with what its draft says now, unless
// another tab did so already.
export async function send_failed_draft(app: App, draft_id: string): Promise<void> {
    const drafts = compose_drafts(app.state);
    await with_lock(draft_lock_name(draft_id), async () => {
        const draft = drafts.get(draft_id);
        const to = draft === undefined ? undefined : recipient_to_show(draft, app.state);
        if (draft?.failed_to_send !== true || to === undefined) {
            return;
        }
        drafts.edit(draft_id, {...draft, is_sending_saving: true, failed_to_send: false});
        await send_draft(app, draft_id, to, content_to_send(draft.content));
    });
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
        text: $t(
            {
                defaultMessage:
                    "{count, plural, one {# draft was deleted.} other {# drafts were deleted.}}",
            },
            {count: 1},
        ),
        action: {
            label: $t({defaultMessage: "Undo"}),
            run() {
                drafts.undelete({[draft_id]: draft});
                feedback.hide();
            },
        },
    });
}

function is_moved(message: Message, draft: Draft): boolean {
    return (
        message.type === "stream" &&
        draft.kind === "channel" &&
        (message.stream_id !== draft.channel_id || message.topic !== draft.topic)
    );
}

// Shows the drafts that failed to send as messages, and removes the
// messages whose draft was sent, deleted, moved or taken to the message
// box, here or in another tab.
export function use_failed_messages({state, actions}: App): void {
    const drafts = compose_drafts(state);
    createEffect(
        () => {
            const failed = new Map(
                Object.entries(drafts.watch_all())
                    .filter(([, draft]) => draft.failed_to_send === true)
                    .toSorted(([, a], [, b]) => a.updated_at - b.updated_at),
            );
            const outdated: number[] = [];
            for (const message_id of state.local_echo_ids) {
                const message = state.messages[message_id];
                if (message?.draft_id === undefined) {
                    continue;
                }
                const draft = failed.get(message.draft_id);
                if (draft !== undefined && !is_moved(message, draft)) {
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
        await new Promise((resolve) => {
            setTimeout(resolve, LOCK_DELAY_MS);
        });
        await with_lock(draft_lock_name(draft_id), async () => {
            await Promise.resolve();
            waiting.delete(draft_id);
            const draft = drafts.get(draft_id);
            if (draft?.is_sending_saving === true) {
                drafts.edit(draft_id, {
                    ...draft,
                    is_sending_saving: false,
                    failed_to_send: true,
                });
            }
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
