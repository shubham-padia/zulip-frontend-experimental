// Unsent messages, as in zulip/zulip's web/src/drafts.ts
// (Apache-2.0): each draft keeps its recipient and content, so that
// replying to the same conversation later restores it. As in Zulip,
// drafts persist in localStorage, so they survive a reload, and stay
// until they are sent or the user deletes them. Zulip removed its
// 30-day expiry in 2024 (zulip/zulip#32176), so drafts here do not
// expire either.

import type {Accessor} from "solid-js";
import {createSignal} from "solid-js";
import * as z from "zod/mini";

import type {AppState} from "../state/types.ts";

export type DraftRecipient =
    | {kind: "channel"; channel_id: number | undefined; topic: string}
    | {kind: "dm"; user_ids: number[]};

export type Draft = DraftRecipient & {
    content: string;
    // Milliseconds since the epoch.
    updated_at: number;
    // Saved as its message was sent; restored only if sending
    // fails.
    is_sending_saving: boolean;
};

export type ComposeDrafts = {
    get_all: () => Record<string, Draft>;
    get: (draft_id: string) => Draft | undefined;
    add: (draft: Draft) => string;
    // Returns whether anything but updated_at changed.
    edit: (draft_id: string, draft: Draft) => boolean;
    delete: (draft_ids: string[]) => void;
    // The number of drafts, for the left sidebar, as Zulip's
    // drafts.set_count. It follows this tab's changes; another tab's
    // show on the next change here.
    count: Accessor<number>;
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

function parse_json(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

// The stored drafts, or undefined when storage is blocked. Drafts
// that do not parse are dropped, as Zulip's draft_model.get does.
function read_drafts(key: string): Map<string, Draft> | undefined {
    let text: string | null;
    try {
        text = localStorage.getItem(key);
    } catch {
        // Storage can be blocked by the browser's privacy settings.
        return undefined;
    }
    const drafts = new Map<string, Draft>();
    const stored = z.record(z.string(), z.unknown()).safeParse(parse_json(text ?? "{}"));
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

function same_draft(a: Draft, b: Draft): boolean {
    if (
        a.content !== b.content ||
        a.is_sending_saving !== b.is_sending_saving ||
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
    const current = (): Map<string, Draft> => read_drafts(key) ?? memory;
    function store(drafts: Map<string, Draft>): void {
        memory = drafts;
        try {
            localStorage.setItem(key, JSON.stringify(Object.fromEntries(drafts)));
        } catch {
            // Blocked or full storage keeps the drafts in memory.
        }
    }

    // As Zulip's drafts.initialize and fix_private_draft_recipient_ids:
    // a draft saved while its message was sending becomes restorable
    // again, since the page reloaded before the send finished, and
    // direct message recipients the server no longer knows go.
    const loaded = current();
    for (const [draft_id, draft] of loaded) {
        loaded.set(
            draft_id,
            draft.kind === "dm"
                ? {
                      ...draft,
                      is_sending_saving: false,
                      user_ids: draft.user_ids.filter((user_id) => is_known_user(user_id)),
                  }
                : {...draft, is_sending_saving: false},
        );
    }
    store(loaded);
    const [count, set_count] = createSignal(loaded.size);
    function save(drafts: Map<string, Draft>): void {
        store(drafts);
        set_count(drafts.size);
    }

    return {
        count,
        get_all: () => Object.fromEntries(current()),
        get: (draft_id) => current().get(draft_id),
        add(draft) {
            const drafts = current();
            const draft_id = new_draft_id(drafts);
            drafts.set(draft_id, draft);
            save(drafts);
            return draft_id;
        },
        edit(draft_id, draft) {
            const drafts = current();
            const old_draft = drafts.get(draft_id);
            if (old_draft === undefined) {
                return false;
            }
            drafts.set(draft_id, draft);
            save(drafts);
            return !same_draft(old_draft, draft);
        },
        delete(draft_ids) {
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
            drafts_storage_key(state.current_user_id),
            (user_id) => state.users[user_id] !== undefined,
        );
        drafts_by_state.set(state, drafts);
    }
    return drafts;
}
