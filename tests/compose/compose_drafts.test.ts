import {flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";

import type {Draft} from "../../src/compose/compose_drafts.ts";
import {compose_drafts, drafts_storage_key} from "../../src/compose/compose_drafts.ts";
import {make_app_state} from "../fixtures/app_state.ts";

const lunch: Draft = {
    kind: "channel",
    channel_id: 9,
    topic: "lunch",
    content: "Pizza?",
    updated_at: 1000,
    is_sending_saving: false,
};

const to_hamlet: Draft = {
    kind: "dm",
    user_ids: [8],
    content: "Hi",
    updated_at: 1000,
    is_sending_saving: false,
};

const key = drafts_storage_key(11);

function stored(): unknown {
    return JSON.parse(localStorage.getItem(key) ?? "null");
}

afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
});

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
    flush();
    expect(drafts.count()).toBe(2);
    drafts.delete([draft_id]);
    expect(drafts.get(draft_id)).toBeUndefined();
    expect(Object.keys(drafts.get_all())).toEqual([other_id]);
    flush();
    expect(drafts.count()).toBe(1);
});

it("keeps drafts in localStorage for the next session of the same user", () => {
    const state = make_app_state();
    const draft_id = compose_drafts(state).add(lunch);
    expect(compose_drafts(state).get(draft_id)).toEqual(lunch);
    expect(stored()).toEqual({[draft_id]: lunch});
    expect(compose_drafts(make_app_state()).get(draft_id)).toEqual(lunch);
    const next_session = compose_drafts(make_app_state());
    const other_user = compose_drafts(make_app_state({current_user_id: 8}));
    flush();
    expect(next_session.count()).toBe(1);
    expect(other_user.get(draft_id)).toBeUndefined();
    expect(other_user.count()).toBe(0);
});

it("shares drafts with other tabs through localStorage", () => {
    const drafts = compose_drafts(make_app_state());
    const other_tab = compose_drafts(make_app_state());
    const draft_id = other_tab.add(lunch);
    expect(drafts.get(draft_id)).toEqual(lunch);
});

it("makes drafts restorable and drops unknown users on load", () => {
    localStorage.setItem(
        key,
        JSON.stringify({
            a: {...lunch, is_sending_saving: true},
            b: {...to_hamlet, user_ids: [8, 99], is_sending_saving: true},
            c: {...lunch, channel_id: undefined},
        }),
    );
    const drafts = compose_drafts(make_app_state());
    expect(drafts.get_all()).toEqual({
        a: lunch,
        b: to_hamlet,
        c: {...lunch, channel_id: undefined},
    });
    expect(stored()).toEqual({
        a: lunch,
        b: to_hamlet,
        c: {
            kind: "channel",
            topic: "lunch",
            content: "Pizza?",
            updated_at: 1000,
            is_sending_saving: false,
        },
    });
});

it("drops stored drafts that do not parse", () => {
    localStorage.setItem(key, JSON.stringify({good: lunch, bad: {content: 5}, worse: "x"}));
    expect(compose_drafts(make_app_state()).get_all()).toEqual({good: lunch});
    expect(stored()).toEqual({good: lunch});

    for (const text of ["not json", "[]", "null"]) {
        localStorage.setItem(key, text);
        expect(compose_drafts(make_app_state()).get_all()).toEqual({});
    }
});

it("picks a new id when the first one is taken", () => {
    vi.spyOn(Date, "now").mockReturnValue(0x10);
    vi.spyOn(Math, "random")
        .mockReturnValueOnce(0.5)
        .mockReturnValueOnce(0.5)
        .mockReturnValue(0.25);
    const drafts = compose_drafts(make_app_state());
    expect(drafts.add(lunch)).toBe("10-8");
    expect(drafts.add(lunch)).toBe("10-4");
});

it("keeps drafts in memory when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
        throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new Error("blocked");
    });
    const drafts = compose_drafts(make_app_state());
    const draft_id = drafts.add(lunch);
    expect(drafts.get(draft_id)).toEqual(lunch);
    drafts.delete([draft_id]);
    expect(drafts.get_all()).toEqual({});
});
