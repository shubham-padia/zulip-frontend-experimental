// Unsent messages, as in zulip/zulip's web/src/drafts.ts
// (Apache-2.0): each draft keeps its recipient and content, so that
// replying to the same conversation later restores it. Drafts live
// in memory only, and belong to one session's state, so they go
// away with it.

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
};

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

// A plain map, rather than a store, so that the compose logic reads
// its own writes at once. Nothing shows the list of drafts yet.
function create_compose_drafts(): ComposeDrafts {
    const drafts = new Map<string, Draft>();
    let next_id = 1;
    return {
        get_all: () => Object.fromEntries(drafts),
        get: (draft_id) => drafts.get(draft_id),
        add(draft) {
            const draft_id = `draft-${next_id}`;
            next_id += 1;
            drafts.set(draft_id, draft);
            return draft_id;
        },
        edit(draft_id, draft) {
            const old_draft = drafts.get(draft_id);
            if (old_draft === undefined) {
                return false;
            }
            drafts.set(draft_id, draft);
            return !same_draft(old_draft, draft);
        },
        delete(draft_ids) {
            for (const draft_id of draft_ids) {
                drafts.delete(draft_id);
            }
        },
    };
}

const drafts_by_state = new WeakMap<AppState, ComposeDrafts>();

export function compose_drafts(state: AppState): ComposeDrafts {
    let drafts = drafts_by_state.get(state);
    if (drafts === undefined) {
        drafts = create_compose_drafts();
        drafts_by_state.set(state, drafts);
    }
    return drafts;
}
