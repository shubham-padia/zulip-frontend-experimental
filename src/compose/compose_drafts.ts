// Unsent messages, as in zulip/zulip's web/src/drafts.ts
// (Apache-2.0): each draft keeps its recipient and content, so that
// replying to the same conversation later restores it. As in Zulip,
// drafts persist in localStorage, so they survive a reload, and stay
// until they are sent or the user deletes them. Zulip removed its
// 30-day expiry in 2024 (zulip/zulip#32176), so drafts here do not
// expire either.

import type {Accessor} from "solid-js";
import {createSignal, untrack} from "solid-js";
import * as z from "zod/mini";

import {is_valid_user_id} from "../people.ts";
import type {AppState} from "../state/types.ts";
import {parse_json} from "../util.ts";

export type DraftRecipient =
    | {kind: "channel"; channel_id: number | undefined; topic: string}
    | {kind: "dm"; user_ids: number[]};

export type Draft = DraftRecipient & {
    content: string;
    // Milliseconds since the epoch.
    updated_at: number;
    // Its message is being sent, or scheduled.
    is_sending_saving: boolean;
    // Its message could not be sent, so its conversation shows it, to
    // edit and send again there, in every tab. See failed_messages.ts.
    failed_to_send?: boolean;
    // The newest message from before it was sent. If the page closes, its
    // message would come after that one.
    sent_after_id?: number;
    // A tab closed while it sent its message, and may have sent it.
    is_maybe_sent?: boolean;
    // It is being scheduled, rather than sent.
    is_scheduling?: boolean;
    // The draft's id on the server, once it is synced there.
    server_id?: number;
};

// A change that the user made, rather than one from the server.
export type DraftChange = {
    draft_id: string;
    // undefined for a new draft.
    before: Draft | undefined;
    // undefined for a deleted draft.
    after: Draft | undefined;
};

export type ComposeDrafts = {
    get_all: () => Record<string, Draft>;
    // Reactive: as get_all, and tracks changes from this tab and
    // others.
    watch_all: Accessor<Record<string, Draft>>;
    get: (draft_id: string) => Draft | undefined;
    add: (draft: Draft) => string;
    // Returns whether anything but updated_at changed. The draft
    // keeps its server id.
    edit: (draft_id: string, draft: Draft) => boolean;
    delete: (draft_ids: string[]) => void;
    // The number of drafts, for the left sidebar, as Zulip's
    // drafts.set_count, but without the messages that are being sent.
    // Reactive, as watch_all.
    count: Accessor<number>;
    // Puts back deleted drafts under their old ids, as new drafts
    // for the server.
    undelete: (drafts: Record<string, Draft>) => void;
    // Calls the listener after each add, edit, delete and undelete.
    on_change: (listener: (change: DraftChange) => void) => () => void;
    // For the server sync, which does not call the listeners: puts
    // a draft as the server has it, under a new id when draft_id is
    // undefined. Returns the draft's id.
    put_synced: (draft_id: string | undefined, draft: Draft) => string;
    // As put_synced for many drafts, in one write.
    put_many_synced: (drafts: [string | undefined, Draft][]) => void;
    delete_synced: (draft_ids: string[]) => void;
};

// Namespaced like the stored account, since the Zulip web app may
// share this origin's localStorage, and per user, since another
// user may log in on the same browser.
export function drafts_storage_key(user_id: number): string {
    return `zulip_new_frontend.drafts.${user_id}`;
}

const stored_draft_schema = z.intersection(
    z.object({
        content: z.string(),
        updated_at: z.number(),
        is_sending_saving: z.boolean(),
        failed_to_send: z.optional(z.boolean()),
        sent_after_id: z.optional(z.number()),
        is_maybe_sent: z.optional(z.boolean()),
        is_scheduling: z.optional(z.boolean()),
        server_id: z.optional(z.number()),
    }),
    z.discriminatedUnion("kind", [
        z.object({
            kind: z.literal("channel"),
            channel_id: z.optional(z.number()),
            topic: z.string(),
        }),
        z.object({kind: z.literal("dm"), user_ids: z.array(z.number())}),
    ]),
);

// The stored text of the drafts, or undefined when storage is
// blocked.
function read_stored_text(key: string): string | undefined {
    try {
        return localStorage.getItem(key) ?? "{}";
    } catch {
        // Storage can be blocked by the browser's privacy settings.
        return undefined;
    }
}

// Drafts that do not parse are dropped, as Zulip's draft_model.get
// does.
function parse_drafts(text: string): Map<string, Draft> {
    const drafts = new Map<string, Draft>();
    const stored = z.record(z.string(), z.unknown()).safeParse(parse_json(text));
    if (!stored.success) {
        return drafts;
    }
    for (const [draft_id, value] of Object.entries(stored.data)) {
        const parsed = stored_draft_schema.safeParse(value);
        if (!parsed.success) {
            continue;
        }
        const draft = parsed.data;
        const base = {
            content: draft.content,
            updated_at: draft.updated_at,
            is_sending_saving: draft.is_sending_saving,
            ...(draft.failed_to_send === true && {failed_to_send: true}),
            ...(draft.sent_after_id !== undefined && {sent_after_id: draft.sent_after_id}),
            ...(draft.is_maybe_sent === true && {is_maybe_sent: true}),
            ...(draft.is_scheduling === true && {is_scheduling: true}),
            ...(draft.server_id !== undefined && {server_id: draft.server_id}),
        };
        drafts.set(
            draft_id,
            draft.kind === "channel"
                ? {...base, kind: "channel", channel_id: draft.channel_id, topic: draft.topic}
                : {...base, kind: "dm", user_ids: draft.user_ids},
        );
    }
    return drafts;
}

function with_server_id(draft: Draft, server_id: number | undefined): Draft {
    const {server_id: _old_server_id, ...rest} = draft;
    return server_id === undefined ? rest : {...rest, server_id};
}

function same_draft(a: Draft, b: Draft): boolean {
    if (
        a.content !== b.content ||
        a.is_sending_saving !== b.is_sending_saving ||
        (a.failed_to_send === true) !== (b.failed_to_send === true) ||
        a.kind !== b.kind
    ) {
        return false;
    }
    if (a.kind === "channel" && b.kind === "channel") {
        return a.channel_id === b.channel_id && a.topic === b.topic;
    }
    return (
        a.kind === "dm" &&
        b.kind === "dm" &&
        a.user_ids.length === b.user_ids.length &&
        a.user_ids.every((user_id, index) => user_id === b.user_ids[index])
    );
}

// As Zulip's draft ids: the time and a random part, so that two tabs
// adding drafts do not pick the same id.
function new_draft_id(drafts: Map<string, Draft>): string {
    let draft_id: string;
    do {
        draft_id = `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
    } while (drafts.has(draft_id));
    return draft_id;
}

// As Zulip's draft_model, every call reads localStorage, so that
// tabs share their drafts. Where storage is blocked, the drafts live
// in memory for the session.
function create_compose_drafts(
    key: string,
    is_known_user: (user_id: number) => boolean,
): ComposeDrafts {
    let memory = new Map<string, Draft>();
    // Whether the storage was full, and so lacks the last changes.
    let is_storage_stale = false;
    // The last stored text and its drafts. Typing in the compose box
    // reads the drafts several times for each key, so only a change
    // from another tab parses them again.
    let parsed: {text: string; drafts: Map<string, Draft>} | undefined;
    const current = (): Map<string, Draft> => {
        const text = is_storage_stale ? undefined : read_stored_text(key);
        if (text === undefined) {
            return new Map(memory);
        }
        if (parsed?.text !== text) {
            parsed = {text, drafts: parse_drafts(text)};
        }
        // Callers change the map they get.
        return new Map(parsed.drafts);
    };
    // Counts writes, so that watch_all updates. Components write
    // drafts as they render, such as when the compose box opens.
    const [version, set_version] = createSignal(0, {ownedWrite: true});
    const bump = (): void => {
        set_version((value) => value + 1);
    };
    const listeners = new Set<(change: DraftChange) => void>();
    function notify(change: DraftChange): void {
        for (const listener of listeners) {
            listener(change);
        }
    }
    function save(drafts: Map<string, Draft>): void {
        memory = drafts;
        try {
            const text = JSON.stringify(Object.fromEntries(drafts));
            localStorage.setItem(key, text);
            parsed = {text, drafts: new Map(drafts)};
            is_storage_stale = false;
        } catch {
            // Blocked or full storage keeps the drafts in memory.
            is_storage_stale = true;
        }
        bump();
    }
    // Another tab changed the drafts.
    window.addEventListener("storage", (event) => {
        if (event.key === key || event.key === null) {
            bump();
        }
    });

    // As Zulip's fix_private_draft_recipient_ids, direct message
    // recipients the server no longer knows go.
    const loaded = current();
    for (const [draft_id, draft] of loaded) {
        if (draft.kind === "dm") {
            loaded.set(draft_id, {
                ...draft,
                user_ids: draft.user_ids.filter((user_id) => is_known_user(user_id)),
            });
        }
    }
    save(loaded);

    return {
        count() {
            version();
            return [...current()].filter(([, draft]) => !draft.is_sending_saving).length;
        },
        get_all: () => Object.fromEntries(current()),
        watch_all() {
            version();
            return Object.fromEntries(current());
        },
        get: (draft_id) => current().get(draft_id),
        add(draft) {
            const drafts = current();
            const draft_id = new_draft_id(drafts);
            const added = with_server_id(draft, undefined);
            drafts.set(draft_id, added);
            save(drafts);
            notify({draft_id, before: undefined, after: added});
            return draft_id;
        },
        edit(draft_id, draft) {
            const drafts = current();
            const old_draft = drafts.get(draft_id);
            if (old_draft === undefined) {
                return false;
            }
            const edited = with_server_id(draft, old_draft.server_id);
            drafts.set(draft_id, edited);
            save(drafts);
            notify({draft_id, before: old_draft, after: edited});
            return !same_draft(old_draft, edited);
        },
        delete(draft_ids) {
            const drafts = current();
            const deleted: [string, Draft][] = [];
            for (const draft_id of draft_ids) {
                const draft = drafts.get(draft_id);
                if (draft !== undefined) {
                    drafts.delete(draft_id);
                    deleted.push([draft_id, draft]);
                }
            }
            save(drafts);
            for (const [draft_id, draft] of deleted) {
                notify({draft_id, before: draft, after: undefined});
            }
        },
        undelete(undeleted) {
            const drafts = current();
            const changes: DraftChange[] = [];
            for (const [draft_id, draft] of Object.entries(undeleted)) {
                const restored = with_server_id(draft, undefined);
                changes.push({draft_id, before: drafts.get(draft_id), after: restored});
                drafts.set(draft_id, restored);
            }
            save(drafts);
            for (const change of changes) {
                notify(change);
            }
        },
        on_change(listener) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        put_synced(draft_id, draft) {
            const drafts = current();
            const id = draft_id ?? new_draft_id(drafts);
            drafts.set(id, draft);
            save(drafts);
            return id;
        },
        put_many_synced(entries) {
            const drafts = current();
            for (const [draft_id, draft] of entries) {
                drafts.set(draft_id ?? new_draft_id(drafts), draft);
            }
            save(drafts);
        },
        delete_synced(draft_ids) {
            const drafts = current();
            for (const draft_id of draft_ids) {
                drafts.delete(draft_id);
            }
            save(drafts);
        },
    };
}

const drafts_by_state = new WeakMap<AppState, ComposeDrafts>();

// The drafts of the session's user, loaded once per session.
export function compose_drafts(state: AppState): ComposeDrafts {
    let drafts = drafts_by_state.get(state);
    if (drafts === undefined) {
        drafts = create_compose_drafts(
            // A session has one user, who never changes.
            drafts_storage_key(untrack(() => state.current_user_id)),
            (user_id) => is_valid_user_id(user_id, state),
        );
        drafts_by_state.set(state, drafts);
    }
    return drafts;
}
