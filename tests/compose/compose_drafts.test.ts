import {expect, it} from "vitest";

import type {Draft} from "../../src/compose/compose_drafts.ts";
import {compose_drafts} from "../../src/compose/compose_drafts.ts";
import {make_app_state} from "../fixtures/app_state.ts";

const lunch: Draft = {
    kind: "channel",
    channel_id: 9,
    topic: "lunch",
    content: "Pizza?",
    updated_at: 1000,
    is_sending_saving: false,
};

it("adds, edits and deletes drafts", () => {
    const drafts = compose_drafts(make_app_state());
    const draft_id = drafts.add(lunch);
    expect(drafts.get(draft_id)).toEqual(lunch);
    expect(drafts.edit(draft_id, {...lunch, updated_at: 2000})).toBe(false);
    expect(drafts.edit(draft_id, {...lunch, topic: "dinner"})).toBe(true);
    expect(drafts.edit(draft_id, {...lunch, kind: "dm", user_ids: [8]})).toBe(true);
    expect(drafts.edit(draft_id, {...lunch, kind: "dm", user_ids: [8]})).toBe(false);
    expect(drafts.edit(draft_id, {...lunch, kind: "dm", user_ids: [9]})).toBe(true);
    expect(drafts.edit("missing", lunch)).toBe(false);
    const other_id = drafts.add({...lunch, content: "Soup?"});
    expect(Object.keys(drafts.get_all())).toEqual([draft_id, other_id]);
    drafts.delete([draft_id]);
    expect(drafts.get(draft_id)).toBeUndefined();
    expect(Object.keys(drafts.get_all())).toEqual([other_id]);
});

it("shares drafts within a session and not across sessions", () => {
    const state = make_app_state();
    const draft_id = compose_drafts(state).add(lunch);
    expect(compose_drafts(state).get(draft_id)).toEqual(lunch);
    expect(compose_drafts(make_app_state()).get(draft_id)).toBeUndefined();
});
