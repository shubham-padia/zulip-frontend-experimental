// @vitest-environment jsdom

import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import type {ServerDraft, ServerDraftData} from "../../src/api/drafts.ts";
import {parse_events} from "../../src/api/server_events.ts";
import type {Draft} from "../../src/compose/compose_drafts.ts";
import {compose_drafts} from "../../src/compose/compose_drafts.ts";
import type {DraftSync} from "../../src/drafts/draft_sync.ts";
import {
    draft_sync_delay_ms,
    from_server_draft,
    start_draft_sync,
    to_server_draft,
} from "../../src/drafts/draft_sync.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import drafts_events_payload from "../fixtures/dev_server/drafts_events.json";

const lunch: Draft = {
    kind: "channel",
    channel_id: 9,
    topic: "lunch",
    content: "Pizza?",
    updated_at: 1_000_000,
    is_sending_saving: false,
};

const server_lunch: ServerDraft = {
    id: 50,
    type: "stream",
    to: [9],
    topic: "lunch",
    content: "Pizza?",
    timestamp: 1000,
};

type Call =
    | {op: "create"; drafts: ServerDraftData[]}
    | {op: "edit"; server_id: number; draft: ServerDraftData}
    | {op: "delete"; server_id: number};

function not_found(): ApiError {
    return new ApiError({msg: "Draft does not exist", code: "BAD_REQUEST", http_status: 404});
}

function setup(): {
    drafts: ReturnType<typeof compose_drafts>;
    sync: DraftSync;
    calls: Call[];
    next_ids: number[];
    fail_next: {error: unknown}[];
    // Holds requests until resolved.
    hold: {promise: Promise<void> | undefined};
    settle: () => Promise<void>;
} {
    const drafts = compose_drafts(make_app_state());
    const calls: Call[] = [];
    const next_ids: number[] = [];
    const fail_next: {error: unknown}[] = [];
    const hold: {promise: Promise<void> | undefined} = {promise: undefined};
    function maybe_fail(): void {
        const failure = fail_next.shift();
        if (failure !== undefined) {
            throw failure.error;
        }
    }
    const sync = start_draft_sync({
        drafts,
        lock_name: "lock",
        api: {
            async create(new_drafts) {
                calls.push({op: "create", drafts: new_drafts});
                await (hold.promise ?? Promise.resolve());
                maybe_fail();
                return next_ids.splice(0, new_drafts.length);
            },
            async edit(server_id, draft) {
                calls.push({op: "edit", server_id, draft});
                await (hold.promise ?? Promise.resolve());
                maybe_fail();
            },
            async delete(server_id) {
                calls.push({op: "delete", server_id});
                await Promise.resolve();
                maybe_fail();
            },
        },
    });
    return {
        drafts,
        sync,
        calls,
        next_ids,
        fail_next,
        hold,
        async settle() {
            await vi.runAllTimersAsync();
        },
    };
}

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
});

describe("conversion", () => {
    it("sends each kind of recipient as the API names it", () => {
        expect(to_server_draft(lunch)).toEqual({
            type: "stream",
            to: [9],
            topic: "lunch",
            content: "Pizza?",
            timestamp: 1000,
        });
        expect(to_server_draft({...lunch, kind: "dm", user_ids: [8, 12]})).toMatchObject({
            type: "private",
            to: [8, 12],
            topic: "",
        });
        expect(to_server_draft({...lunch, kind: "dm", user_ids: []})).toMatchObject({
            type: "",
            to: [],
        });
        expect(to_server_draft({...lunch, channel_id: undefined})).toMatchObject({
            type: "",
            to: [],
            topic: "",
        });
    });

    it("reads the server's drafts, keeping what the server drops", () => {
        expect(from_server_draft(server_lunch)).toEqual({...lunch, server_id: 50});
        expect(from_server_draft({...server_lunch, type: "private", to: [8]})).toMatchObject({
            kind: "dm",
            user_ids: [8],
        });
        const unaddressed = {...server_lunch, type: "" as const, to: [], topic: ""};
        expect(
            from_server_draft(server_lunch, {...lunch, failed_to_send: true}).failed_to_send,
        ).toBe(true);
        expect(from_server_draft(unaddressed)).toMatchObject({
            kind: "channel",
            channel_id: undefined,
            topic: "",
        });
        expect(from_server_draft(unaddressed, {...lunch, kind: "dm", user_ids: []})).toMatchObject({
            kind: "dm",
            user_ids: [],
        });
        expect(from_server_draft(unaddressed, {...lunch, channel_id: undefined})).toMatchObject({
            kind: "channel",
            topic: "lunch",
        });
    });

    it("parses the development server's drafts events", () => {
        const batch = parse_events(drafts_events_payload.events);
        expect(batch.events.map((event) => event.type === "drafts" && event.op)).toEqual([
            "add",
            "update",
            "remove",
        ]);
    });
});

describe("the user's changes", () => {
    it("creates a new draft once typing pauses, then edits it", async () => {
        const {drafts, sync, calls, next_ids, settle} = setup();
        sync.on_register(true, []);
        next_ids.push(50);
        const draft_id = drafts.add(lunch);
        drafts.edit(draft_id, {...lunch, content: "Pizza?!"});
        await vi.advanceTimersByTimeAsync(draft_sync_delay_ms - 1);
        expect(calls).toEqual([]);
        await settle();
        expect(calls).toEqual([
            {op: "create", drafts: [to_server_draft({...lunch, content: "Pizza?!"})]},
        ]);
        expect(drafts.get(draft_id)?.server_id).toBe(50);

        drafts.edit(draft_id, {...lunch, content: "Soup?"});
        await settle();
        expect(calls.at(-1)).toEqual({
            op: "edit",
            server_id: 50,
            draft: to_server_draft({...lunch, content: "Soup?"}),
        });
    });

    it("edits again when the draft changed while it was sent", async () => {
        const {drafts, sync, calls, next_ids, settle} = setup();
        sync.on_register(true, []);
        next_ids.push(50);
        const draft_id = drafts.add(lunch);
        await vi.advanceTimersByTimeAsync(draft_sync_delay_ms);
        // The create is in flight.
        drafts.edit(draft_id, {...lunch, content: "Soup?"});
        await settle();
        expect(calls.map((call) => call.op)).toEqual(["create", "edit"]);
    });

    it("deletes a synced draft at once, and one deleted while created", async () => {
        const {drafts, sync, calls, next_ids, settle} = setup();
        sync.on_register(true, []);
        const synced_id = drafts.put_synced(undefined, {...lunch, server_id: 40});
        drafts.delete([synced_id]);
        await vi.advanceTimersByTimeAsync(0);
        expect(calls).toEqual([{op: "delete", server_id: 40}]);

        next_ids.push(51);
        const draft_id = drafts.add(lunch);
        await vi.advanceTimersByTimeAsync(draft_sync_delay_ms);
        drafts.delete([draft_id]);
        await settle();
        expect(calls.slice(1)).toEqual([
            {op: "create", drafts: [to_server_draft(lunch)]},
            {op: "delete", server_id: 51},
        ]);
        expect(drafts.get_all()).toEqual({});
    });

    it("never sends a draft that is a message being sent, or empty", async () => {
        const {drafts, sync, calls, settle} = setup();
        sync.on_register(true, []);
        const draft_id = drafts.add({...lunch, is_sending_saving: true});
        drafts.add({...lunch, content: "  "});
        await settle();
        drafts.delete([draft_id]);
        await settle();
        expect(calls).toEqual([]);
    });

    it("creates a draft again that is gone from the server", async () => {
        const {drafts, sync, calls, next_ids, fail_next, settle} = setup();
        sync.on_register(true, []);
        const draft_id = drafts.put_synced(undefined, {...lunch, server_id: 40});
        fail_next.push({error: not_found()});
        next_ids.push(52);
        drafts.edit(draft_id, {...lunch, content: "Soup?"});
        await settle();
        expect(calls.map((call) => call.op)).toEqual(["edit", "create"]);
        expect(drafts.get(draft_id)?.server_id).toBe(52);
    });

    it("treats a draft already deleted on the server as deleted", async () => {
        const {drafts, sync, calls, fail_next, settle} = setup();
        sync.on_register(true, []);
        const draft_id = drafts.put_synced(undefined, {...lunch, server_id: 40});
        fail_next.push({error: not_found()});
        drafts.delete([draft_id]);
        await settle();
        drafts.add({...lunch, content: "Soup?"});
        await settle();
        expect(calls.map((call) => call.op)).toEqual(["delete", "create"]);
    });

    it("keeps a draft local when a request fails, until the next change", async () => {
        const {drafts, sync, calls, next_ids, fail_next, settle} = setup();
        sync.on_register(true, []);
        fail_next.push({error: new TypeError("offline")});
        const draft_id = drafts.add(lunch);
        await settle();
        expect(drafts.get(draft_id)?.server_id).toBeUndefined();
        next_ids.push(53);
        drafts.edit(draft_id, {...lunch, content: "Soup?"});
        await settle();
        expect(calls.map((call) => call.op)).toEqual(["create", "create"]);
        expect(drafts.get(draft_id)?.server_id).toBe(53);

        const synced_id = drafts.put_synced(undefined, {...lunch, server_id: 41});
        fail_next.push({error: new TypeError("offline")});
        drafts.delete([synced_id]);
        await settle();
        expect(calls.at(-1)).toEqual({op: "delete", server_id: 41});
    });

    it("does nothing while the setting is off, or after stopping", async () => {
        const {drafts, sync, calls, settle} = setup();
        sync.on_register(false, []);
        drafts.add(lunch);
        await settle();
        sync.on_register(true, []);
        await settle();
        expect(calls).toHaveLength(1);
        sync.stop();
        drafts.add(lunch);
        await settle();
        expect(calls).toHaveLength(1);
    });
});

describe("events", () => {
    it("adds, edits and removes drafts from other clients", () => {
        const {drafts, sync} = setup();
        sync.on_register(true, []);
        sync.on_events([{id: 1, type: "drafts", op: "add", drafts: [server_lunch]}], true);
        const [draft_id] = Object.keys(drafts.get_all());
        expect(drafts.get_all()).toEqual({[draft_id!]: {...lunch, server_id: 50}});

        const edited = {...server_lunch, content: "Soup?", timestamp: 2000};
        sync.on_events([{id: 2, type: "drafts", op: "update", draft: edited}], true);
        expect(drafts.get(draft_id!)).toEqual({
            ...lunch,
            content: "Soup?",
            updated_at: 2_000_000,
            server_id: 50,
        });

        sync.on_events([{id: 3, type: "drafts", op: "remove", draft_id: 50}], true);
        expect(drafts.get_all()).toEqual({});

        // An edit of a draft this client never saw adds it.
        sync.on_events([{id: 4, type: "drafts", op: "update", draft: edited}], true);
        expect(Object.values(drafts.get_all())).toMatchObject([{content: "Soup?"}]);
    });

    it("keeps a single copy of a draft whose event beats its create", async () => {
        const {drafts, sync, next_ids, hold, settle} = setup();
        sync.on_register(true, []);
        next_ids.push(50);
        const {promise, resolve} = Promise.withResolvers<undefined>();
        hold.promise = promise;
        const draft_id = drafts.add(lunch);
        await vi.advanceTimersByTimeAsync(draft_sync_delay_ms);
        sync.on_events([{id: 1, type: "drafts", op: "add", drafts: [server_lunch]}], true);
        // Not even a moment with a second copy.
        expect(Object.keys(drafts.get_all())).toEqual([draft_id]);
        resolve(undefined);
        await settle();
        expect(drafts.get_all()).toEqual({[draft_id]: {...lunch, server_id: 50}});
        // The event of this client's own create changes nothing.
        sync.on_events([{id: 2, type: "drafts", op: "add", drafts: [server_lunch]}], true);
        expect(Object.keys(drafts.get_all())).toEqual([draft_id]);
    });

    it("adds another client's draft that comes during a create that fails", async () => {
        const {drafts, sync, fail_next, hold, settle} = setup();
        sync.on_register(true, []);
        fail_next.push({error: new Error("offline")});
        const {promise, resolve} = Promise.withResolvers<undefined>();
        hold.promise = promise;
        const draft_id = drafts.add({...lunch, content: "Soup?"});
        await vi.advanceTimersByTimeAsync(draft_sync_delay_ms);
        sync.on_events([{id: 1, type: "drafts", op: "add", drafts: [server_lunch]}], true);
        resolve(undefined);
        await settle();
        const {[draft_id]: own, ...others} = drafts.get_all();
        expect(own?.content).toBe("Soup?");
        expect(Object.values(others)).toEqual([{...lunch, server_id: 50}]);
    });

    it("ignores edits older than a change not yet sent, and its echo", async () => {
        const {drafts, sync, calls, settle} = setup();
        sync.on_register(true, []);
        const draft_id = drafts.put_synced(undefined, {...lunch, server_id: 50});
        drafts.edit(draft_id, {...lunch, content: "Soup? "});
        const stale = {...server_lunch, content: "Old"};
        sync.on_events([{id: 1, type: "drafts", op: "update", draft: stale}], true);
        expect(drafts.get(draft_id)?.content).toBe("Soup? ");
        await settle();
        expect(calls).toHaveLength(1);
        // The server strips the content.
        const echo = {...server_lunch, content: "Soup?", timestamp: 5000};
        sync.on_events([{id: 2, type: "drafts", op: "update", draft: echo}], true);
        expect(drafts.get(draft_id)?.content).toBe("Soup? ");
    });

    it("keeps the end of a draft that is too long for the server", () => {
        const {drafts, sync} = setup();
        sync.on_register(true, []);
        const draft_id = drafts.put_synced(undefined, {
            ...lunch,
            content: "Soup and a pie",
            server_id: 50,
        });
        const cut = {...server_lunch, content: "Soup\n[message truncated]", timestamp: 5000};
        sync.on_events([{id: 1, type: "drafts", op: "update", draft: cut}], true);
        expect(drafts.get(draft_id)?.content).toBe("Soup and a pie");
        const other = {...cut, content: "Rice\n[message truncated]"};
        sync.on_events([{id: 2, type: "drafts", op: "update", draft: other}], true);
        expect(drafts.get(draft_id)?.content).toBe("Rice\n[message truncated]");
    });

    it("ignores drafts events while the setting is off", () => {
        const {drafts, sync} = setup();
        sync.on_register(false, []);
        sync.on_events([{id: 1, type: "drafts", op: "add", drafts: [server_lunch]}], false);
        expect(drafts.get_all()).toEqual({});
    });
});

describe("register", () => {
    it("brings the store and the server in line", async () => {
        const {drafts, sync, calls, next_ids, settle} = setup();
        const newer_here = drafts.put_synced(undefined, {
            ...lunch,
            content: "Here",
            updated_at: 9_000_000,
            server_id: 1,
        });
        const newer_there = drafts.put_synced(undefined, {...lunch, server_id: 2});
        const same = drafts.put_synced(undefined, {...lunch, server_id: 3});
        const duplicate = drafts.put_synced(undefined, {...lunch, server_id: 3});
        const deleted_there = drafts.put_synced(undefined, {...lunch, server_id: 4});
        const local = drafts.put_synced(undefined, {...lunch, content: "Local"});
        const sending = drafts.put_synced(undefined, {...lunch, is_sending_saving: true});
        next_ids.push(60);
        sync.on_register(true, [
            {...server_lunch, id: 1},
            {...server_lunch, id: 2, content: "There", timestamp: 5000},
            {...server_lunch, id: 3},
            {...server_lunch, id: 5, content: "Only there"},
        ]);
        await settle();
        const all = drafts.get_all();
        expect(all[newer_here]?.content).toBe("Here");
        expect(all[newer_there]).toEqual({
            ...lunch,
            content: "There",
            updated_at: 5_000_000,
            server_id: 2,
        });
        expect(all[same]).toEqual({...lunch, server_id: 3});
        expect(all[duplicate]).toBeUndefined();
        expect(all[deleted_there]).toBeUndefined();
        expect(all[local]?.server_id).toBe(60);
        expect(all[sending]?.server_id).toBeUndefined();
        expect(Object.values(all).filter((draft) => draft.content === "Only there")).toEqual([
            {...lunch, content: "Only there", server_id: 5},
        ]);
        expect(calls).toEqual([
            {op: "create", drafts: [to_server_draft({...lunch, content: "Local"})]},
            {
                op: "edit",
                server_id: 1,
                draft: to_server_draft({...lunch, content: "Here", updated_at: 9_000_000}),
            },
        ]);
    });

    it("keeps drafts the register response may have left out", () => {
        const {drafts, sync} = setup();
        const draft_id = drafts.put_synced(undefined, {...lunch, server_id: 4});
        const full = Array.from({length: 1000}, (_, index) => ({...server_lunch, id: 100 + index}));
        sync.on_register(true, full);
        expect(drafts.get(draft_id)).toBeDefined();
    });

    it("uploads drafts in batches, and handles drafts that changed meanwhile", async () => {
        const {drafts, sync, calls, next_ids, settle} = setup();
        const ids = Array.from({length: 101}, () => drafts.put_synced(undefined, lunch));
        next_ids.push(...Array.from({length: 101}, (_, index) => 200 + index));
        sync.on_register(true, []);
        await Promise.resolve();
        // While the first batch is created, one draft is deleted and
        // one is created by an edit.
        const [first, second] = ids;
        drafts.delete([first!]);
        drafts.put_synced(second, {...lunch, server_id: 999});
        await settle();
        expect(calls.map((call) => (call.op === "create" ? call.drafts.length : 0))).toEqual([
            100, 1, 0, 0, 0,
        ]);
        expect(calls.slice(2)).toEqual([
            {op: "delete", server_id: 200},
            {op: "delete", server_id: 201},
            {op: "edit", server_id: 999, draft: to_server_draft(lunch)},
        ]);
        expect(drafts.get(second!)?.server_id).toBe(999);
        expect(drafts.get(ids[2]!)?.server_id).toBe(202);
    });

    it("forgets server ids when the setting goes off, and uploads when on", async () => {
        const {drafts, sync, calls, next_ids, settle} = setup();
        sync.on_register(true, []);
        const draft_id = drafts.put_synced(undefined, {...lunch, server_id: 40});
        drafts.edit(draft_id, {...lunch, content: "Soup?"});
        sync.on_events(
            [
                {
                    id: 1,
                    type: "user_settings",
                    op: "update",
                    property: "enable_drafts_synchronization",
                    value: false,
                },
            ],
            false,
        );
        expect(drafts.get(draft_id)?.server_id).toBeUndefined();
        await settle();
        expect(calls).toEqual([]);

        next_ids.push(41);
        sync.on_events([], true);
        await settle();
        expect(calls).toEqual([
            {op: "create", drafts: [to_server_draft({...lunch, content: "Soup?"})]},
        ]);
        expect(drafts.get(draft_id)?.server_id).toBe(41);

        sync.on_register(false, []);
        expect(drafts.get(draft_id)?.server_id).toBeUndefined();
    });

    it("drops a create that finishes after the setting went off", async () => {
        const {drafts, sync, next_ids, hold, settle} = setup();
        sync.on_register(true, []);
        next_ids.push(50);
        const {promise, resolve} = Promise.withResolvers<undefined>();
        hold.promise = promise;
        const draft_id = drafts.add(lunch);
        await vi.advanceTimersByTimeAsync(draft_sync_delay_ms);
        sync.on_events([], false);
        resolve(undefined);
        await settle();
        expect(drafts.get(draft_id)?.server_id).toBeUndefined();
    });

    it("keeps going when an upload fails", async () => {
        const {drafts, sync, fail_next, settle} = setup();
        const draft_id = drafts.put_synced(undefined, lunch);
        fail_next.push({error: new TypeError("offline")});
        sync.on_register(true, []);
        await settle();
        expect(drafts.get(draft_id)?.server_id).toBeUndefined();
    });
});

describe("edge cases", () => {
    it("runs each sync under a lock that tabs share", async () => {
        const request = vi.fn(async (_name: string, task: () => Promise<unknown>) => task());
        vi.stubGlobal("navigator", {locks: {request}});
        const {drafts, sync, calls, next_ids, settle} = setup();
        sync.on_register(true, []);
        next_ids.push(50);
        drafts.add(lunch);
        await settle();
        expect(calls).toHaveLength(1);
        expect(request).toHaveBeenCalledWith("lock", expect.any(Function));
        vi.unstubAllGlobals();
    });

    it("keeps a change made during a sync for the next sync", async () => {
        const {drafts, sync, calls, hold, fail_next, settle} = setup();
        sync.on_register(true, []);
        const draft_id = drafts.put_synced(undefined, {...lunch, server_id: 40});
        const {promise, resolve} = Promise.withResolvers<undefined>();
        hold.promise = promise;
        drafts.delete([draft_id]);
        await vi.advanceTimersByTimeAsync(0);
        // A second delete of the same id waits for the first.
        drafts.undelete({[draft_id]: lunch});
        drafts.delete([draft_id]);
        drafts.put_synced(draft_id, {...lunch, server_id: 41});
        drafts.delete([draft_id]);
        await vi.advanceTimersByTimeAsync(0);
        // A register meanwhile leaves the pending draft alone.
        const kept = drafts.put_synced(undefined, {...lunch, server_id: 42});
        drafts.edit(kept, {...lunch, content: "Soup?"});
        sync.on_register(true, [{...server_lunch, id: 42}]);
        expect(drafts.get(kept)?.content).toBe("Soup?");
        fail_next.push({error: new ApiError({msg: "", code: "BAD_REQUEST", http_status: 400})});
        resolve(undefined);
        await settle();
        expect(calls.filter((call) => call.op === "delete")).toEqual([
            {op: "delete", server_id: 40},
            {op: "delete", server_id: 41},
        ]);
    });

    it("refuses an edit the server rejects, and stops with changes pending", async () => {
        const {drafts, sync, calls, fail_next, settle} = setup();
        sync.on_register(true, []);
        const draft_id = drafts.put_synced(undefined, {...lunch, server_id: 40});
        fail_next.push({error: new ApiError({msg: "", code: "BAD_REQUEST", http_status: 400})});
        drafts.edit(draft_id, {...lunch, content: "Soup?"});
        await settle();
        expect(drafts.get(draft_id)?.server_id).toBe(40);
        drafts.edit(draft_id, {...lunch, content: "Pie?"});
        sync.stop();
        await settle();
        expect(calls).toHaveLength(1);
    });
});

it("syncs a change that came during a request after it, unless stopped", async () => {
    const {drafts, sync, calls, hold, fail_next, settle} = setup();
    sync.on_register(true, []);
    const draft_id = drafts.add(lunch);
    const {promise, resolve} = Promise.withResolvers<undefined>();
    hold.promise = promise;
    await vi.advanceTimersByTimeAsync(draft_sync_delay_ms);
    drafts.edit(draft_id, {...lunch, content: "Soup?"});
    await vi.advanceTimersByTimeAsync(draft_sync_delay_ms);
    sync.stop();
    resolve(undefined);
    await settle();
    // The server returned no id, and the sync stopped.
    expect(calls).toHaveLength(1);
    expect(drafts.get(draft_id)?.server_id).toBeUndefined();

    localStorage.clear();
    const second = setup();
    second.sync.on_register(true, []);
    const synced_id = second.drafts.put_synced(undefined, {...lunch, server_id: 40});
    const held = Promise.withResolvers<undefined>();
    second.hold.promise = held.promise;
    second.drafts.edit(synced_id, {...lunch, content: "Soup?"});
    await vi.advanceTimersByTimeAsync(draft_sync_delay_ms);
    // Deleted here while the edit finds it deleted elsewhere.
    second.fail_next.push({error: not_found()});
    second.drafts.delete([synced_id]);
    held.resolve(undefined);
    await second.settle();
    expect(second.calls.map((call) => call.op)).toEqual(["edit", "delete"]);
    expect(fail_next).toEqual([]);
});
