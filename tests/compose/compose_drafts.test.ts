// @vitest-environment jsdom

import {createEffect, createRoot, flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";

import type {Draft, DraftChange} from "../../src/compose/compose_drafts.ts";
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
    // A message that is on its way is no draft to the user.
    drafts.edit(other_id, {...lunch, is_sending_saving: true});
    flush();
    expect(drafts.count()).toBe(0);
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

it("parses the stored drafts again only when another tab changed them", () => {
    const drafts = compose_drafts(make_app_state());
    const other_tab = compose_drafts(make_app_state());
    const draft_id = drafts.add(lunch);
    const parse = vi.spyOn(JSON, "parse");
    for (const content of ["Pizza? Or", "Pizza? Or soup?"]) {
        drafts.edit(draft_id, {...drafts.get(draft_id)!, content});
        expect(drafts.count()).toBe(1);
    }
    expect(parse).not.toHaveBeenCalled();
    other_tab.edit(draft_id, {...lunch, content: "Soup."});
    parse.mockClear();
    expect(drafts.get(draft_id)?.content).toBe("Soup.");
    expect(parse).toHaveBeenCalledOnce();
});

it("drops unknown users on load", () => {
    localStorage.setItem(
        key,
        JSON.stringify({
            a: lunch,
            b: {...to_hamlet, user_ids: [8, 99]},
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

it("keeps drafts in memory when storage is full", () => {
    const drafts = compose_drafts(make_app_state());
    const saved_id = drafts.add(lunch);
    const set_item = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError");
    });
    const draft_id = drafts.add(lunch);
    expect(Object.keys(drafts.get_all())).toEqual([saved_id, draft_id]);
    drafts.delete([saved_id]);
    expect(Object.keys(drafts.get_all())).toEqual([draft_id]);

    set_item.mockRestore();
    const next_id = drafts.add(lunch);
    expect(Object.keys(drafts.get_all())).toEqual([draft_id, next_id]);
    expect(Object.keys(compose_drafts(make_app_state()).get_all())).toEqual([draft_id, next_id]);
});

it("keeps a draft's server id when the draft is edited", () => {
    const drafts = compose_drafts(make_app_state());
    const draft_id = drafts.put_synced(undefined, {...lunch, server_id: 5});
    drafts.edit(draft_id, {...lunch, content: "Soup?"});
    expect(drafts.get(draft_id)).toEqual({...lunch, content: "Soup?", server_id: 5});
    // A new draft is not on the server yet.
    expect(drafts.get(drafts.add({...lunch, server_id: 6}))).toEqual(lunch);
    expect(stored()).toMatchObject({[draft_id]: {server_id: 5}});
});

it("tells listeners about the user's changes, but not the server's", () => {
    const drafts = compose_drafts(make_app_state());
    const changes: DraftChange[] = [];
    const stop = drafts.on_change((change) => {
        changes.push(change);
    });
    const draft_id = drafts.add(lunch);
    drafts.edit(draft_id, to_hamlet);
    drafts.delete([draft_id, "missing"]);
    drafts.undelete({[draft_id]: {...to_hamlet, server_id: 3}});
    const synced_id = drafts.put_synced(undefined, lunch);
    drafts.delete_synced([synced_id]);
    drafts.put_many_synced([
        [draft_id, lunch],
        [undefined, to_hamlet],
    ]);
    expect(Object.values(drafts.get_all())).toEqual([lunch, to_hamlet]);
    expect(changes).toEqual([
        {draft_id, before: undefined, after: lunch},
        {draft_id, before: lunch, after: to_hamlet},
        {draft_id, before: to_hamlet, after: undefined},
        // An undeleted draft is a new draft for the server.
        {draft_id, before: undefined, after: to_hamlet},
    ]);
    stop();
    drafts.add(lunch);
    expect(changes).toHaveLength(4);
});

it("updates watchers on changes from this tab and others", () => {
    const drafts = compose_drafts(make_app_state());
    const counts: number[] = [];
    const dispose = createRoot((dispose_root) => {
        createEffect(
            () => Object.keys(drafts.watch_all()).length,
            (count) => {
                counts.push(count);
            },
        );
        return dispose_root;
    });
    flush();
    drafts.add(lunch);
    flush();
    // Another tab writes storage, which fires a storage event here.
    localStorage.setItem(key, "{}");
    window.dispatchEvent(new StorageEvent("storage", {key: "unrelated"}));
    flush();
    expect(counts).toEqual([0, 1]);
    window.dispatchEvent(new StorageEvent("storage", {key}));
    flush();
    expect(counts).toEqual([0, 1, 0]);
    dispose();
});
