// @vitest-environment jsdom

import {flush} from "solid-js";
import {afterEach, expect, it} from "vitest";

import type {Draft} from "../../src/compose/compose_drafts.ts";
import {compose_drafts} from "../../src/compose/compose_drafts.ts";
import {compose_controller} from "../../src/compose/compose_state.ts";
import {restore_draft} from "../../src/drafts/restore_draft.ts";
import {make_app_state} from "../fixtures/app_state.ts";

const lunch: Draft = {
    kind: "channel",
    channel_id: 9,
    topic: "lunch",
    content: "Pizza?",
    updated_at: 1000,
    is_sending_saving: false,
};

afterEach(() => {
    window.location.hash = "";
    localStorage.clear();
});

it("opens the draft's conversation with the draft in the box", () => {
    const state = make_app_state();
    restore_draft(state, compose_drafts(state).add(lunch), undefined);
    flush();
    expect(window.location.hash).toContain("topic/lunch");
    expect(compose_controller(state).snapshot()).toMatchObject({open: true, content: "Pizza?"});
});

it("takes a message that failed to send from its conversation to the box", () => {
    const state = make_app_state();
    const drafts = compose_drafts(state);
    const draft_id = drafts.add({...lunch, failed_to_send: true});
    restore_draft(state, draft_id, undefined);
    expect(drafts.get(draft_id)?.failed_to_send).toBe(false);
});

it("only opens the conversation of a message that is being sent", () => {
    const state = make_app_state();
    const draft_id = compose_drafts(state).add({...lunch, is_sending_saving: true});
    restore_draft(state, draft_id, undefined);
    flush();
    expect(window.location.hash).toContain("topic/lunch");
    expect(compose_controller(state).snapshot().open).toBe(false);
});

it("goes to the channel of a draft that has no topic yet", () => {
    const state = make_app_state();
    restore_draft(state, compose_drafts(state).add({...lunch, topic: ""}), undefined);
    flush();
    expect(window.location.hash).toContain("channel/9");
    expect(compose_controller(state).snapshot()).toMatchObject({open: true, content: "Pizza?"});
});

it("opens a draft without a conversation where the user is", () => {
    const state = make_app_state();
    const draft_id = compose_drafts(state).add({...lunch, channel_id: undefined, topic: ""});
    restore_draft(state, draft_id, undefined);
    flush();
    expect(window.location.hash).toBe("");
    expect(compose_controller(state).snapshot()).toMatchObject({open: true, content: "Pizza?"});
});

it("does nothing for a draft that is gone", () => {
    const state = make_app_state();
    restore_draft(state, "gone", undefined);
    flush();
    expect(compose_controller(state).snapshot().open).toBe(false);
});
