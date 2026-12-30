// Syncs the drafts store with the server's drafts, for users with
// the enable_drafts_synchronization setting, so that their drafts
// follow them to their other clients. The Zulip web app does not do
// this yet (its API docs mark the endpoints
// x-pending-web-implementation), so this follows the API docs
// (https://zulip.com/api/create-drafts): the server keeps each
// draft under its own id, and `drafts` events tell every client
// about adds, edits and deletes.
//
// localStorage stays the source the UI reads, as without sync: the
// sync pushes the user's changes to the server, and puts the
// server's changes into the store. When the setting is off, drafts
// stay in this browser only.

import {ApiError} from "../api/client.ts";
import type {ServerDraft, ServerDraftData} from "../api/drafts.ts";
import type {ServerEvent} from "../api/server_events.ts";
import type {ComposeDrafts, Draft, DraftChange} from "../compose/compose_drafts.ts";
import {with_lock} from "../web_lock.ts";

export type DraftSyncApi = {
    create: (drafts: ServerDraftData[]) => Promise<number[]>;
    edit: (server_id: number, draft: ServerDraftData) => Promise<void>;
    delete: (server_id: number) => Promise<void>;
};

export type DraftSync = {
    // The setting and the drafts from a register response.
    on_register: (enabled: boolean, server_drafts: ServerDraft[]) => void;
    // A poll's events, with the setting after they applied.
    on_events: (events: ServerEvent[], enabled: boolean) => void;
    stop: () => void;
};

// The user types in bursts, and the compose box saves the draft on
// each key, so edits go to the server once typing pauses this long.
export const draft_sync_delay_ms = 2000;

// The register response lists at most this many drafts, the newest
// (the server's MAX_DRAFTS_IN_REGISTER_RESPONSE).
const max_drafts_in_register_response = 1000;

// Drafts created in one request, when many wait to be uploaded.
const max_drafts_per_create = 100;

export function to_server_draft(draft: Draft): ServerDraftData {
    const base = {content: draft.content, timestamp: draft.updated_at / 1000};
    if (draft.kind === "channel" && draft.channel_id !== undefined) {
        return {...base, type: "stream", to: [draft.channel_id], topic: draft.topic};
    }
    if (draft.kind === "dm" && draft.user_ids.length > 0) {
        return {...base, type: "private", to: [...draft.user_ids], topic: ""};
    }
    return {...base, type: "", to: [], topic: ""};
}

// The server strips whitespace around a draft's content, and
// refuses an empty one.
function is_syncable(draft: Draft): boolean {
    return !draft.is_sending_saving && draft.content.trim() !== "";
}

// The server's draft as a draft for the store. A draft with no
// recipient keeps the local one's kind, and one whose message could
// not be sent stays so, which the server does not keep.
export function from_server_draft(server_draft: ServerDraft, local?: Draft): Draft {
    const base = {
        content: server_draft.content,
        updated_at: server_draft.timestamp * 1000,
        is_sending_saving: false,
        ...(local?.failed_to_send === true && {failed_to_send: true}),
        ...(local?.is_maybe_sent === true && {is_maybe_sent: true}),
        server_id: server_draft.id,
    };
    const [channel_id] = server_draft.to;
    if (server_draft.type === "stream" && channel_id !== undefined) {
        return {...base, kind: "channel", channel_id, topic: server_draft.topic};
    }
    if (server_draft.type === "private" && server_draft.to.length > 0) {
        return {...base, kind: "dm", user_ids: [...server_draft.to]};
    }
    if (local?.kind === "dm" && local.user_ids.length === 0) {
        return {...base, kind: "dm", user_ids: []};
    }
    return {
        ...base,
        kind: "channel",
        channel_id: undefined,
        topic: local?.kind === "channel" && local.channel_id === undefined ? local.topic : "",
    };
}

// What the server puts at the end of a draft longer than a message may
// be, in place of the rest.
const TRUNCATION_MESSAGE = "\n[message truncated]";

function same_content(content: string, server_content: string): boolean {
    return (
        content.trim() === server_content ||
        (server_content.endsWith(TRUNCATION_MESSAGE) &&
            content.trim().startsWith(server_content.slice(0, -TRUNCATION_MESSAGE.length)))
    );
}

// Whether the server's draft says what the local one says.
function same_as_server(draft: Draft, server_draft: ServerDraft): boolean {
    const data = to_server_draft(draft);
    const to = new Set(data.to);
    return (
        data.type === server_draft.type &&
        data.topic === server_draft.topic &&
        to.size === new Set(server_draft.to).size &&
        server_draft.to.every((id) => to.has(id)) &&
        same_content(draft.content, server_draft.content)
    );
}

function is_not_found(error: unknown): boolean {
    return error instanceof ApiError && error.http_status === 404;
}

type Pending = {
    timer: ReturnType<typeof setTimeout> | undefined;
    running: boolean;
    // Another change came while the sync ran.
    again: boolean;
    // Server drafts of this draft to delete.
    deleted_server_ids: number[];
};

type DraftsEvent = Extract<ServerEvent, {type: "drafts"}>;

export function start_draft_sync(options: {
    drafts: ComposeDrafts;
    api: DraftSyncApi;
    // Held while a tab of this user syncs drafts, so that two tabs, which
    // share the stored drafts, never create the same draft twice.
    lock_name: string;
}): DraftSync {
    const {drafts, api, lock_name} = options;
    let enabled = false;
    let stopped = false;
    // Drafts with changes not yet on the server, by draft id.
    const pending = new Map<string, Pending>();
    // The drafts events that came while drafts were being created,
    // which may tell of those drafts before their ids are known here.
    let creates_running = 0;
    let held_events: DraftsEvent[] = [];

    function has_pending(draft_id: string): boolean {
        return pending.has(draft_id);
    }

    function entry_for(draft_id: string): Pending {
        let entry = pending.get(draft_id);
        if (entry === undefined) {
            entry = {timer: undefined, running: false, again: false, deleted_server_ids: []};
            pending.set(draft_id, entry);
        }
        return entry;
    }

    function find_by_server_id(server_id: number): string[] {
        return Object.entries(drafts.get_all())
            .filter(([, draft]) => draft.server_id === server_id)
            .map(([draft_id]) => draft_id);
    }

    function schedule(draft_id: string, delay_ms: number): void {
        if (!enabled || stopped) {
            return;
        }
        const entry = entry_for(draft_id);
        clearTimeout(entry.timer);
        entry.timer = setTimeout(() => {
            entry.timer = undefined;
            void run(draft_id, entry);
        }, delay_ms);
    }

    async function run(draft_id: string, entry: Pending): Promise<void> {
        if (entry.running) {
            entry.again = true;
            return;
        }
        entry.running = true;
        try {
            await with_lock(lock_name, async () => sync_draft(draft_id, entry));
        } catch {
            // Offline, or the server refused the draft, such as for a
            // channel the user left. The next change, or the next
            // register, tries again.
        } finally {
            entry.running = false;
            if (entry.again) {
                entry.again = false;
                schedule(draft_id, 0);
            } else if (entry.timer === undefined && pending.get(draft_id) === entry) {
                pending.delete(draft_id);
            }
        }
    }

    // Puts one draft's state on the server: deletes the server copies
    // it no longer has, then creates or edits it.
    async function sync_draft(draft_id: string, entry: Pending): Promise<void> {
        for (const server_id of entry.deleted_server_ids) {
            try {
                await api.delete(server_id);
            } catch (error) {
                if (!is_not_found(error)) {
                    throw error;
                }
            }
            entry.deleted_server_ids = entry.deleted_server_ids.filter((id) => id !== server_id);
        }
        const draft = drafts.get(draft_id);
        if (draft === undefined || !is_syncable(draft) || !enabled) {
            return;
        }
        if (draft.server_id === undefined) {
            await create_drafts([draft], ([server_id]) => {
                if (server_id !== undefined) {
                    adopt_server_id(draft_id, server_id);
                }
            });
            return;
        }
        try {
            await api.edit(draft.server_id, to_server_draft(draft));
        } catch (error) {
            if (!is_not_found(error)) {
                throw error;
            }
            // Gone from the server, such as after the setting was off
            // for a while: create it again.
            const current = drafts.get(draft_id);
            if (current !== undefined) {
                drafts.put_synced(draft_id, without_server_id(current));
                entry.again = true;
            }
        }
    }

    // Creates the drafts on the server, and applies the events that
    // came meanwhile once the drafts here have their ids. Otherwise a
    // draft would show twice until the server's answer.
    async function create_drafts(
        new_drafts: Draft[],
        adopt: (server_ids: number[]) => void,
    ): Promise<void> {
        creates_running += 1;
        try {
            adopt(await api.create(new_drafts.map((draft) => to_server_draft(draft))));
        } finally {
            creates_running -= 1;
            if (creates_running === 0) {
                const events = held_events;
                held_events = [];
                for (const event of events) {
                    apply_drafts_event(event);
                }
            }
        }
    }

    // A draft of this tab now has this server id.
    function adopt_server_id(draft_id: string, server_id: number): void {
        if (!enabled) {
            // The server deleted its drafts as the setting went off.
            return;
        }
        const current = drafts.get(draft_id);
        if (current === undefined) {
            // Deleted while it was created.
            entry_for(draft_id).deleted_server_ids.push(server_id);
            schedule(draft_id, 0);
            return;
        }
        // Another client's sync, or a new register response, may have
        // added the draft a second time.
        drafts.delete_synced(find_by_server_id(server_id).filter((id) => id !== draft_id));
        drafts.put_synced(draft_id, {...current, server_id});
    }

    function without_server_id(draft: Draft): Draft {
        const {server_id: _server_id, ...rest} = draft;
        return rest;
    }

    // Creates every draft that is only here, a batch per request.
    async function upload_unsynced(): Promise<void> {
        await with_lock(lock_name, async () => {
            const unsynced = Object.entries(drafts.get_all()).filter(
                ([draft_id, draft]) =>
                    draft.server_id === undefined && is_syncable(draft) && !has_pending(draft_id),
            );
            for (let start = 0; start < unsynced.length; start += max_drafts_per_create) {
                const batch = unsynced.slice(start, start + max_drafts_per_create);
                await create_drafts(
                    batch.map(([, draft]) => draft),
                    (server_ids) => {
                        for (const [index, [draft_id]] of batch.entries()) {
                            const server_id = server_ids[index];
                            if (server_id === undefined) {
                                continue;
                            }
                            if (drafts.get(draft_id)?.server_id === undefined) {
                                adopt_server_id(draft_id, server_id);
                            } else {
                                // Created meanwhile, by a change in this tab.
                                entry_for(draft_id).deleted_server_ids.push(server_id);
                                schedule(draft_id, 0);
                            }
                        }
                    },
                );
            }
        });
    }

    function forget_server_ids(): void {
        drafts.put_many_synced(
            Object.entries(drafts.get_all())
                .filter(([, draft]) => draft.server_id !== undefined)
                .map(([draft_id, draft]) => [draft_id, without_server_id(draft)]),
        );
    }

    function set_enabled(new_enabled: boolean): void {
        enabled = new_enabled;
        if (!enabled) {
            // The server deletes its drafts when the setting goes off,
            // and keeps the local copies, which become local drafts.
            for (const entry of pending.values()) {
                clearTimeout(entry.timer);
            }
            pending.clear();
            held_events = [];
            forget_server_ids();
        }
    }

    function on_change({draft_id, before, after}: DraftChange): void {
        if (!enabled) {
            return;
        }
        if (after === undefined) {
            if (before?.server_id !== undefined) {
                entry_for(draft_id).deleted_server_ids.push(before.server_id);
                schedule(draft_id, 0);
            }
            return;
        }
        schedule(draft_id, draft_sync_delay_ms);
    }
    const stop_listening = drafts.on_change(on_change);

    // Brings the store in line with the server's drafts: a draft
    // newer on one side wins, drafts deleted on the server go, and
    // drafts only here are created there.
    function reconcile(server_drafts: ServerDraft[]): void {
        // The server's drafts already include what the events tell.
        held_events = [];
        const by_id = new Map(server_drafts.map((server_draft) => [server_draft.id, server_draft]));
        const matched = new Set<number>();
        const complete = server_drafts.length < max_drafts_in_register_response;
        const updates: [string | undefined, Draft][] = [];
        const deleted: string[] = [];
        for (const [draft_id, draft] of Object.entries(drafts.get_all())) {
            if (draft.server_id === undefined || has_pending(draft_id)) {
                if (draft.server_id !== undefined) {
                    matched.add(draft.server_id);
                }
                continue;
            }
            const server_draft = by_id.get(draft.server_id);
            if (server_draft === undefined || matched.has(draft.server_id)) {
                // Deleted on the server, or a second copy here.
                if (complete || matched.has(draft.server_id)) {
                    deleted.push(draft_id);
                }
                continue;
            }
            matched.add(draft.server_id);
            if (same_as_server(draft, server_draft)) {
                continue;
            }
            const local_seconds = Math.floor(draft.updated_at / 1000);
            if (server_draft.timestamp > local_seconds) {
                updates.push([draft_id, from_server_draft(server_draft, draft)]);
            } else {
                schedule(draft_id, 0);
            }
        }
        for (const server_draft of server_drafts) {
            if (!matched.has(server_draft.id)) {
                updates.push([undefined, from_server_draft(server_draft)]);
            }
        }
        drafts.delete_synced(deleted);
        drafts.put_many_synced(updates);
        void (async () => {
            try {
                await upload_unsynced();
            } catch {
                // As for one draft, in run().
            }
        })();
    }

    function apply_drafts_event(event: DraftsEvent): void {
        switch (event.op) {
            case "add":
                for (const server_draft of event.drafts) {
                    if (find_by_server_id(server_draft.id).length === 0) {
                        drafts.put_synced(undefined, from_server_draft(server_draft));
                    }
                }
                return;
            case "update": {
                const [draft_id] = find_by_server_id(event.draft.id);
                const draft = draft_id === undefined ? undefined : drafts.get(draft_id);
                // A change here that is not on the server yet is
                // newer than the event.
                if (draft_id !== undefined && has_pending(draft_id)) {
                    return;
                }
                if (draft !== undefined && same_as_server(draft, event.draft)) {
                    return;
                }
                drafts.put_synced(draft_id, from_server_draft(event.draft, draft));
                return;
            }
            case "remove":
                drafts.delete_synced(find_by_server_id(event.draft_id));
                return;
        }
    }

    return {
        on_register(new_enabled, server_drafts) {
            set_enabled(new_enabled);
            if (enabled) {
                reconcile(server_drafts);
            }
        },
        on_events(events, new_enabled) {
            for (const event of events) {
                if (event.type !== "drafts" || !enabled) {
                    continue;
                }
                if (creates_running > 0) {
                    held_events.push(event);
                } else {
                    apply_drafts_event(event);
                }
            }
            if (new_enabled !== enabled) {
                set_enabled(new_enabled);
                if (enabled) {
                    // The server has no drafts now.
                    reconcile([]);
                }
            }
        },
        stop() {
            stopped = true;
            stop_listening();
            for (const entry of pending.values()) {
                clearTimeout(entry.timer);
            }
            pending.clear();
            held_events = [];
        },
    };
}
