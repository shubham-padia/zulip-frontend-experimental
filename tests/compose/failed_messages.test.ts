// @vitest-environment jsdom

import {createRoot, createStore, flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";

import type {Draft} from "../../src/compose/compose_drafts.ts";
import {compose_drafts, drafts_storage_key} from "../../src/compose/compose_drafts.ts";
import {
    delete_failed_draft,
    keep_draft_sending,
    send_failed_draft,
    send_with_draft,
    use_failed_messages,
} from "../../src/compose/failed_messages.ts";
import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {create_actions} from "../../src/state/actions.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {test_account} from "../fixtures/render_with_app.tsx";

const to_hamlet = {kind: "dm" as const, user_ids: [8]};

const failed: Draft = {
    ...to_hamlet,
    content: "Hi",
    updated_at: 1000,
    is_sending_saving: false,
    failed_to_send: true,
};

type Answer = "fail" | Promise<{id: number}> | {id: number};

const tabs: (() => void)[] = [];

// A tab of the app, with the real drafts and actions, and a server that
// gives the answers in turn.
function open_tab(...answers: Answer[]): {
    // What the server has of the user's messages since, or "offline".
    on_server: string[];
    app: {state: AppState; actions: ReturnType<typeof create_actions>};
    drafts: ReturnType<typeof compose_drafts>;
    sent: string[];
    note_delivered: (local_id: number, message_id: number) => void;
    // The texts and drafts of the failed messages on screen.
    shown: () => [string, string | undefined][];
} {
    const [state, update] = createStore(make_app_state());
    const actions = create_actions({
        account: test_account,
        state,
        update,
        signal: new AbortController().signal,
        queue_id: () => "q1",
        restart_events: vi.fn(),
        max_message_id: () => 40,
        on_log_out: vi.fn(),
        on_log_in: vi.fn(),
    });
    const sent: string[] = [];
    const on_server: string[] = [];
    vi.stubGlobal(
        "fetch",
        vi.fn(async (_url: string, {method, body}: {method: string; body: string}) => {
            if (method === "GET") {
                if (on_server[0] === "offline") {
                    throw new TypeError("Failed to fetch");
                }
                return Response.json({
                    result: "success",
                    msg: "",
                    messages: on_server.map((content) => ({content})),
                });
            }
            sent.push(new URLSearchParams(body).get("content") ?? "");
            const answer = await answers.shift();
            if (answer === undefined || answer === "fail") {
                throw new TypeError("Failed to fetch");
            }
            return Response.json({result: "success", msg: "", ...answer});
        }),
    );
    const app = {state, actions};
    tabs.push(
        createRoot((dispose) => {
            use_failed_messages(app);
            return dispose;
        }),
    );
    flush();
    return {
        app,
        drafts: compose_drafts(state),
        sent,
        on_server,
        note_delivered: actions.note_delivered,
        shown() {
            flush();
            return state.local_echo_ids
                .map((id) => state.messages[id]!)
                .filter((message) => message.failed_request === true)
                .map((message) => [message.content, message.draft_id]);
        },
    };
}

// What the browser does in the user's other tabs.
function tell_other_tabs(): void {
    window.dispatchEvent(new StorageEvent("storage", {key: drafts_storage_key(11)}));
    flush();
}

async function wait_a_moment(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
}

afterEach(() => {
    document.body.replaceChildren();
    for (const close of tabs.splice(0)) {
        close();
    }
    localStorage.clear();
    vi.unstubAllGlobals();
});

it("keeps a message as a draft until it is sent", async () => {
    const answer = Promise.withResolvers<{id: number}>();
    const {app, drafts, shown} = open_tab(answer.promise);
    const on_sent = vi.fn();
    const sending = send_with_draft(app, undefined, to_hamlet, "Hi", on_sent);
    expect(Object.values(drafts.get_all())).toMatchObject([
        {content: "Hi", is_sending_saving: true},
    ]);
    answer.resolve({id: 42});
    await sending;
    expect(drafts.get_all()).toEqual({});
    expect(on_sent).toHaveBeenCalledTimes(1);
    expect(shown()).toEqual([]);
});

it("shows a message that failed, also after a reload", async () => {
    const {app, drafts, shown} = open_tab("fail");
    const draft_id = drafts.add({...failed, is_sending_saving: true, failed_to_send: false});
    await send_with_draft(app, draft_id, to_hamlet, "Hi");
    expect(shown()).toEqual([["<p>Hi</p>", draft_id]]);
    expect(drafts.get(draft_id)).toMatchObject({is_sending_saving: false, failed_to_send: true});

    const reloaded = open_tab();
    expect(reloaded.shown()).toEqual([["<p>Hi</p>", draft_id]]);
});

it("keeps a message that failed after its draft was deleted", async () => {
    const {app, drafts, shown} = open_tab("fail");
    const sending = send_with_draft(app, undefined, to_hamlet, "Hi");
    drafts.delete(Object.keys(drafts.get_all()));
    await sending;
    expect(Object.values(drafts.get_all())).toMatchObject([{content: "Hi", failed_to_send: true}]);
    expect(shown()).toHaveLength(1);
});

it("sends a failed message again with what the user made of it", async () => {
    const {app, drafts, sent, shown} = open_tab("fail", "fail", {id: 42});
    const draft_id = drafts.add({...failed, is_sending_saving: true, failed_to_send: false});
    const on_sent = vi.fn();
    await send_with_draft(app, draft_id, to_hamlet, "Hi", on_sent);
    await send_failed_draft(app, draft_id);
    expect(shown()).toEqual([["<p>Hi</p>", draft_id]]);
    drafts.edit(draft_id, {...failed, content: "\n*Hello*  "});
    await send_failed_draft(app, draft_id);
    expect(sent).toEqual(["Hi", "Hi", "*Hello*"]);
    expect(shown()).toEqual([]);
    expect(drafts.get_all()).toEqual({});
    expect(app.state.messages[42]?.content).toBe("<p><em>Hello</em></p>");
    expect(on_sent).toHaveBeenCalledTimes(1);
});

it("sends a failed message from one tab only", async () => {
    const drafts = compose_drafts(make_app_state());
    const draft_id = drafts.add(failed);
    const other = open_tab();
    const answer = Promise.withResolvers<{id: number}>();
    const {app, sent} = open_tab(answer.promise);
    const sending = [
        send_failed_draft(app, draft_id),
        send_failed_draft(app, draft_id),
        // The other tab has not heard of it yet.
        send_failed_draft(other.app, draft_id),
    ];
    await wait_a_moment();
    tell_other_tabs();
    expect(other.shown()).toEqual([]);
    answer.resolve({id: 42});
    await Promise.all(sending);
    expect(sent).toEqual(["Hi"]);
    expect(drafts.get_all()).toEqual({});
});

it("counts a message as sent when its event comes late, unless the user wrote on", async () => {
    const {app, drafts, note_delivered} = open_tab("fail", "fail");
    const first = drafts.add({...failed, is_sending_saving: true});
    await send_with_draft(app, first, to_hamlet, "Hi");
    note_delivered(40.01, 42);
    expect(drafts.get_all()).toEqual({});

    const second = drafts.add({...failed, is_sending_saving: true});
    await send_with_draft(app, second, to_hamlet, "Hi");
    drafts.edit(second, {...failed, content: "Hi, and more"});
    note_delivered(40.02, 43);
    expect(drafts.get(second)).toMatchObject({content: "Hi, and more", failed_to_send: true});
});

it("shows a message that another tab left while sending it", async () => {
    const drafts = compose_drafts(make_app_state());
    const draft_id = drafts.add({...failed, is_sending_saving: true, failed_to_send: false});
    const other_tab = Promise.withResolvers<undefined>();
    keep_draft_sending(draft_id, other_tab.promise);
    vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout"]});
    const {shown} = open_tab();
    await vi.advanceTimersByTimeAsync(1000);
    expect(shown()).toEqual([]);
    other_tab.resolve(undefined);
    await vi.advanceTimersByTimeAsync(500);
    expect(shown()).toEqual([["<p>Hi</p>", draft_id]]);
    vi.useRealTimers();
});

it("believes a tab that it sent the message, though it hears so late", async () => {
    const drafts = compose_drafts(make_app_state());
    const draft_id = drafts.add({...failed, is_sending_saving: true, failed_to_send: false});
    vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout"]});
    const {shown} = open_tab();
    // It has the lock now.
    await vi.advanceTimersByTimeAsync(600);
    drafts.delete([draft_id]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(shown()).toEqual([]);
    expect(drafts.get_all()).toEqual({});
    vi.useRealTimers();
});

it("makes an ordinary draft of a message that a closed tab was scheduling", async () => {
    const drafts = compose_drafts(make_app_state());
    const {failed_to_send: _failed, ...draft} = failed;
    const draft_id = drafts.add({...draft, is_sending_saving: true, is_scheduling: true});
    vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout"]});
    const {shown} = open_tab();
    await vi.advanceTimersByTimeAsync(1100);
    expect(shown()).toEqual([]);
    vi.useRealTimers();
    expect(drafts.get(draft_id)).toEqual({...draft, is_sending_saving: false});
});

it("does not bring back a message that the server turned out to have", async () => {
    const answer = Promise.withResolvers<{id: number}>();
    const {app, drafts, shown, note_delivered} = open_tab("fail", answer.promise);
    await send_with_draft(app, undefined, to_hamlet, "Hi");
    const [draft_id] = Object.keys(drafts.get_all());
    const resending = send_failed_draft(app, draft_id!);
    // The event of the first try.
    note_delivered(40.01, 42);
    expect(drafts.get_all()).toEqual({});
    answer.reject(new TypeError("Failed to fetch"));
    await resending;
    expect(drafts.get_all()).toEqual({});
    expect(shown()).toEqual([]);
});

it("sends a message once more only when asked to", async () => {
    const {app, drafts, sent} = open_tab("fail", "fail");
    const draft_id = drafts.add(failed);
    await Promise.all([send_failed_draft(app, draft_id), send_failed_draft(app, draft_id)]);
    expect(sent).toEqual(["Hi"]);
    await send_failed_draft(app, draft_id);
    expect(sent).toEqual(["Hi", "Hi"]);
});

it("does not send a message that another tab sent just now", async () => {
    const {app, drafts, sent} = open_tab();
    const draft_id = drafts.add(failed);
    drafts.delete([draft_id]);
    await send_failed_draft(app, draft_id);
    expect(sent).toEqual([]);
});

it("leaves messages alone that have no draft", async () => {
    const {app, shown} = open_tab("fail");
    await expect(app.actions.send_message(to_hamlet, "Hi")).rejects.toThrow();
    expect(shown()).toEqual([["<p>Hi</p>", undefined]]);
});

it("keeps a message where it was sent, whatever the topic field had", async () => {
    const {app, drafts} = open_tab("fail");
    const lunch = {kind: "channel" as const, channel_id: 9, topic: "lunch"};
    const draft_id = drafts.add({
        ...lunch,
        topic: "lunch ",
        content: "Hi",
        updated_at: 1000,
        is_sending_saving: true,
    });
    await send_with_draft(app, draft_id, lunch, "Hi");
    flush();
    expect(drafts.get(draft_id)).toMatchObject({topic: "lunch"});
    expect(app.state.local_echo_ids).toEqual([40.01]);
});

it("does not show a message that arrived though its tab closed", async () => {
    const drafts = compose_drafts(make_app_state());
    const sending = {...failed, is_sending_saving: true, failed_to_send: false, sent_after_id: 40};
    const arrived = drafts.add(sending);
    const lost = drafts.add({...sending, content: "Bye"});
    vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout"]});
    const {shown, on_server} = open_tab();
    on_server.push("Hi");
    await vi.advanceTimersByTimeAsync(1100);
    vi.useRealTimers();
    await vi.waitFor(() => {
        expect(shown()).toEqual([["<p>Bye</p>", lost]]);
    });
    expect(drafts.get(arrived)).toBeUndefined();
    expect(drafts.get(lost)?.is_maybe_sent).toBe(true);
});

it("does not claim to know what the server has while it can't ask", async () => {
    const drafts = compose_drafts(make_app_state());
    const draft_id = drafts.add({
        ...failed,
        is_sending_saving: true,
        failed_to_send: false,
        sent_after_id: 40,
    });
    vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout"]});
    const {app, shown, on_server} = open_tab("fail");
    on_server.push("offline");
    await vi.advanceTimersByTimeAsync(1100);
    vi.useRealTimers();
    await vi.waitFor(() => {
        expect(shown()).toEqual([["<p>Hi</p>", draft_id]]);
    });
    // Failing again says nothing about the first try.
    await send_failed_draft(app, draft_id);
    expect(drafts.get(draft_id)).toMatchObject({is_maybe_sent: true, sent_after_id: 40});
});

it("keeps what the user writes in another tab while the app checks", async () => {
    const drafts = compose_drafts(make_app_state());
    const sending = {...failed, is_sending_saving: true, failed_to_send: false, sent_after_id: 40};
    const draft_id = drafts.add(sending);
    vi.useFakeTimers({toFake: ["setTimeout", "clearTimeout"]});
    const {on_server} = open_tab();
    on_server.push("Hi");
    const answer = Promise.withResolvers<undefined>();
    const fetch_now = fetch;
    vi.stubGlobal("fetch", async (...args: Parameters<typeof fetch>) => {
        await answer.promise;
        return fetch_now(...args);
    });
    await vi.advanceTimersByTimeAsync(1100);
    vi.useRealTimers();
    drafts.edit(draft_id, {...sending, content: "Hi, and more"});
    answer.resolve(undefined);
    await vi.waitFor(() => {
        expect(drafts.get(draft_id)).toMatchObject({content: "Hi, and more", failed_to_send: true});
    });
});

it("moves a failed message with its topic", () => {
    const {app, drafts, shown} = open_tab();
    const lunch = {...failed, kind: "channel" as const, channel_id: 9, topic: "lunch"};
    const draft_id = drafts.add(lunch);
    expect(shown()).toHaveLength(1);
    drafts.edit(draft_id, {...lunch, topic: "\u{2714} lunch"});
    expect(shown()).toHaveLength(1);
    const [message_id] = app.state.local_echo_ids;
    expect(app.state.messages[message_id!]).toMatchObject({topic: "\u{2714} lunch"});

    // Another client gave the draft other recipients.
    drafts.put_synced(draft_id, failed);
    expect(shown()).toHaveLength(1);
    drafts.put_synced(draft_id, {...failed, user_ids: [8, 7]});
    expect(shown()).toHaveLength(1);
    expect(app.state.messages[app.state.local_echo_ids[0]!]).toMatchObject({
        type: "private",
        recipient_ids: [7, 8, 11],
    });
});

it("tells of a message that failed out of sight, to send it again", async () => {
    const {app, drafts} = open_tab("fail", {id: 43}, "fail", "fail");
    const feedback = hotkey_feedback(app.state);
    const draft_id = drafts.add({...failed, is_sending_saving: true});
    await send_with_draft(app, draft_id, to_hamlet, "Hi");
    await vi.waitFor(() => {
        flush();
        expect(feedback.current()?.text).toMatch(/^Your message to .+ was not sent\.$/);
    });
    feedback.current()?.action?.run();
    flush();
    expect(feedback.current()).toBeUndefined();
    await vi.waitFor(() => {
        expect(drafts.get(draft_id)).toBeUndefined();
    });

    // Its card is on screen here.
    document.body.innerHTML = `<div class="message-feed-list"></div>`;
    const feed = document.querySelector(".message-feed-list")!;
    const card = document.createElement("form");
    card.className = "failed-message-card";
    const footer = document.createElement("div");
    footer.className = "failed-message-footer";
    card.append(footer);
    feed.append(card);
    const rect = new DOMRect(0, 0, 100, 100);
    feed.getBoundingClientRect = () => rect;
    footer.getBoundingClientRect = () => rect;
    const shown_id = drafts.add({...failed, is_sending_saving: true});
    card.dataset["draftId"] = shown_id;
    await send_with_draft(app, shown_id, to_hamlet, "Hi");
    await new Promise((resolve) => {
        setTimeout(resolve, 400);
    });
    expect(feedback.current()).toBeUndefined();

    // Only its text is, not what says that it failed.
    footer.getBoundingClientRect = () => new DOMRect(0, 90, 100, 30);
    void send_failed_draft(app, shown_id);
    await vi.waitFor(() => {
        flush();
        expect(feedback.current()).toBeDefined();
    });
});

it("shows only messages of conversations that the user can see", () => {
    const drafts = compose_drafts(make_app_state());
    drafts.add({...failed, user_ids: []});
    const channel = {...failed, kind: "channel" as const, topic: "lunch"};
    drafts.add({...channel, channel_id: undefined});
    drafts.add({...channel, channel_id: 999});
    drafts.add({...channel, channel_id: 9, content: "Lunch"});
    const {shown} = open_tab();
    expect(shown().map(([content]) => content)).toEqual(["<p>Lunch</p>"]);
});

it("keeps the order in which the messages were written", () => {
    const {drafts, shown} = open_tab();
    vi.useFakeTimers({toFake: ["Date"]});
    const [, second] = ["First", "Second", "Third"].map((content) => {
        vi.advanceTimersByTime(1000);
        return drafts.add({...failed, content});
    });
    vi.useRealTimers();
    drafts.edit(second!, {...failed, content: "Second, changed", updated_at: Date.now() + 9000});
    expect(shown()).toHaveLength(3);
    const reloaded = open_tab();
    expect(reloaded.shown().map(([content]) => content)).toEqual([
        "<p>First</p>",
        "<p>Second, changed</p>",
        "<p>Third</p>",
    ]);
});

it("leaves a deleted message deleted if the server turned out to have it", async () => {
    const {app, drafts, note_delivered} = open_tab("fail");
    const draft_id = drafts.add({...failed, is_sending_saving: true});
    await send_with_draft(app, draft_id, to_hamlet, "Hi");
    delete_failed_draft(app.state, draft_id);
    note_delivered(40.01, 42);
    hotkey_feedback(app.state).current()?.action?.run();
    expect(drafts.get_all()).toEqual({});
});

it("deletes a failed message, and takes it back", () => {
    const {app, drafts, shown} = open_tab();
    const draft_id = drafts.add(failed);
    expect(shown()).toHaveLength(1);
    delete_failed_draft(app.state, draft_id);
    delete_failed_draft(app.state, draft_id);
    expect(shown()).toEqual([]);
    expect(drafts.get_all()).toEqual({});

    const feedback = hotkey_feedback(app.state);
    expect(feedback.current()?.text).toBe("Message deleted.");
    feedback.current()?.action?.run();
    expect(shown()).toEqual([["<p>Hi</p>", draft_id]]);
    expect(feedback.current()).toBeUndefined();
});
