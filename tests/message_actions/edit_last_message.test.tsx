import {afterEach, beforeEach, describe, expect, it} from "vitest";

import type {ComposeSnapshot} from "../../src/compose/compose_state.ts";
import {
    edit_last_message,
    focus_in_empty_compose,
    last_message_sent_by_me,
} from "../../src/message_actions/edit_last_message.tsx";
import type {AppState, Message} from "../../src/state/types.ts";
import {make_app_state, make_channel_message} from "../fixtures/app_state.ts";
import {
    clean_up_feed_environment,
    press,
    render_feed,
    row,
    settle,
    setup_feed_environment,
} from "../fixtures/message_actions_feed.tsx";

// Iago (11) is the current user; the edit limit is 600 seconds.
function state_with(messages: Message[], unread: number[] = []): AppState {
    return make_app_state({
        messages: Object.fromEntries(messages.map((message) => [message.id, message])),
        unread_message_ids: Object.fromEntries(unread.map((id) => [id, true as const])),
    });
}

const now = (): number => Math.floor(Date.now() / 1000);

describe("last_message_sent_by_me", () => {
    it("finds the user's last message in the feed", () => {
        const state = state_with([
            make_channel_message({id: 1, sender_id: 11}),
            make_channel_message({id: 2, sender_id: 11}),
            make_channel_message({id: 3, sender_id: 8}),
        ]);
        expect(last_message_sent_by_me(state, [1, 2, 3])?.id).toBe(2);
        expect(last_message_sent_by_me(state, [1, 3])?.id).toBe(1);
        expect(last_message_sent_by_me(state, [3])).toBeUndefined();
        expect(last_message_sent_by_me(state, [])).toBeUndefined();
    });
});

describe("edit_last_message", () => {
    const options = {message_ids: [1, 2, 3], selected_id: 3, marks_as_read: true};

    it("edits the user's last message", () => {
        const state = state_with([
            make_channel_message({id: 1, sender_id: 11, timestamp: now()}),
            make_channel_message({id: 2, sender_id: 11, timestamp: now()}),
            make_channel_message({id: 3, sender_id: 8, timestamp: now()}),
        ]);
        expect(edit_last_message(state, options)).toEqual({kind: "edit", message_id: 2});
    });

    it("does nothing when the last message may not be edited", () => {
        const older = make_channel_message({id: 1, sender_id: 11, timestamp: now()});
        // Not an older message either, as in the web app.
        const cases: Message[] = [
            make_channel_message({id: 2, sender_id: 11, timestamp: now() - 700}),
            make_channel_message({id: 2, sender_id: 11, timestamp: now(), is_local_echo: true}),
            make_channel_message({
                id: 2,
                sender_id: 11,
                timestamp: now(),
                submessages: [
                    {id: 1, message_id: 2, sender_id: 11, msg_type: "widget", content: "{}"},
                ],
            }),
        ];
        for (const message of cases) {
            const state = state_with([older, message]);
            expect(edit_last_message(state, {...options, message_ids: [1, 2]})).toBeUndefined();
        }
        const disallowed = state_with([older]);
        disallowed.realm.realm_allow_message_editing = false;
        expect(edit_last_message(disallowed, {...options, message_ids: [1]})).toBeUndefined();
    });

    it("allows five seconds past the time limit", () => {
        const state = state_with([
            make_channel_message({id: 1, sender_id: 11, timestamp: now() - 603}),
        ]);
        expect(edit_last_message(state, {...options, message_ids: [1]})).toEqual({
            kind: "edit",
            message_id: 1,
        });
    });

    it("asks first when selecting it would read unread messages", () => {
        const messages = [
            make_channel_message({id: 1, sender_id: 8, timestamp: now()}),
            make_channel_message({id: 2, sender_id: 8, timestamp: now()}),
            make_channel_message({id: 3, sender_id: 8, timestamp: now()}),
            make_channel_message({id: 4, sender_id: 11, timestamp: now()}),
        ];
        const state = state_with(messages, [2, 3]);
        const ids = [1, 2, 3, 4];
        expect(
            edit_last_message(state, {message_ids: ids, selected_id: 1, marks_as_read: true}),
        ).toEqual({kind: "confirm", message_id: 4, unread_count: 2});
        expect(
            edit_last_message(state, {message_ids: ids, selected_id: 2, marks_as_read: true}),
        ).toEqual({kind: "confirm", message_id: 4, unread_count: 1});
        expect(
            edit_last_message(state, {message_ids: ids, selected_id: 1, marks_as_read: false}),
        ).toEqual({kind: "edit", message_id: 4});
        expect(
            edit_last_message(state, {message_ids: ids, selected_id: 3, marks_as_read: true}),
        ).toEqual({kind: "edit", message_id: 4});
    });
});

describe("focus_in_empty_compose", () => {
    let compose: HTMLElement;
    function field(html: string): Element {
        compose.innerHTML = html;
        return compose.firstElementChild!;
    }
    const channel = (
        fields: Partial<{channel_id: number; topic: string; content: string}>,
    ): ComposeSnapshot => ({
        open: true,
        recipient: {kind: "channel", channel_id: fields.channel_id, topic: fields.topic ?? ""},
        content: fields.content ?? "",
    });

    beforeEach(() => {
        compose = document.createElement("section");
        compose.className = "compose";
        document.body.append(compose);
    });
    afterEach(() => {
        document.body.replaceChildren();
    });

    it("is true in the empty message field", () => {
        const textarea = field(`<textarea class="compose-textarea"></textarea>`);
        expect(focus_in_empty_compose(channel({channel_id: 9, topic: "a"}), textarea)).toBe(true);
        expect(focus_in_empty_compose(channel({content: "hi"}), textarea)).toBe(false);
        expect(focus_in_empty_compose({...channel({}), open: false}, textarea)).toBe(false);
    });

    it("needs an empty recipient field", () => {
        const topic = field(`<input class="topic-input">`);
        expect(focus_in_empty_compose(channel({channel_id: 9}), topic)).toBe(true);
        expect(focus_in_empty_compose(channel({channel_id: 9, topic: "a"}), topic)).toBe(false);
        const picker = field(`<button class="channel-picker-button"></button>`);
        expect(focus_in_empty_compose(channel({}), picker)).toBe(true);
        expect(focus_in_empty_compose(channel({channel_id: 9}), picker)).toBe(false);
        const dm_input = field(`<div class="dm-recipient-pills"><input></div>`).firstElementChild;
        const dm = (user_ids: number[]): ComposeSnapshot => ({
            open: true,
            recipient: {kind: "dm", user_ids},
            content: "",
        });
        expect(focus_in_empty_compose(dm([]), dm_input)).toBe(true);
        expect(focus_in_empty_compose(dm([8]), dm_input)).toBe(false);
    });

    it("is false outside the compose box", () => {
        const outside = document.createElement("textarea");
        outside.className = "compose-textarea";
        document.body.append(outside);
        expect(focus_in_empty_compose(channel({}), outside)).toBe(false);
        expect(focus_in_empty_compose(channel({}), null)).toBe(false);
        expect(focus_in_empty_compose(channel({}), field(`<button></button>`))).toBe(false);
    });
});

describe("the ← shortcut in a feed", () => {
    beforeEach(setup_feed_environment);
    afterEach(clean_up_feed_environment);

    it("edits the user's last message", async () => {
        const app = await render_feed();
        row(app, 1).click();
        press("ArrowLeft");
        await settle();
        expect(row(app, 2).querySelector(".message-edit-form")).not.toBeNull();
        expect(row(app, 2).classList).toContain("message-row-selected");
        app.dispose();
    });

    it("leaves ← to a text field that is not the compose box", async () => {
        const app = await render_feed();
        const input = document.createElement("input");
        document.body.append(input);
        input.focus();
        press("ArrowLeft", {}, input);
        await settle();
        expect(row(app, 2).querySelector(".message-edit-form")).toBeNull();
        app.dispose();
    });
});
