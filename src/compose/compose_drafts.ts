// Unsent compose text for each narrow, so switching narrows and
// back keeps what the user typed. Drafts live in memory only, and
// belong to one session's state, so they go away with it.

import {createStore} from "solid-js";

import type {AppState} from "../state/types.ts";

export type ComposeDraft = {
    content: string;
    // Undefined until the user edits the topic field, which then
    // keeps their topic over the narrow's own.
    topic: string | undefined;
};

export type ComposeDrafts = {
    // Reactive: reading it in a tracking scope follows changes.
    get: (key: string) => ComposeDraft;
    set_content: (key: string, content: string) => void;
    set_topic: (key: string, topic: string) => void;
};

const empty_draft: ComposeDraft = {content: "", topic: undefined};

function create_compose_drafts(): ComposeDrafts {
    const [drafts, set_drafts] = createStore<Record<string, ComposeDraft>>({});
    return {
        get: (key) => drafts[key] ?? empty_draft,
        set_content(key, content) {
            set_drafts((draft) => {
                const existing = draft[key];
                if (existing === undefined) {
                    draft[key] = {...empty_draft, content};
                } else {
                    existing.content = content;
                }
            });
        },
        set_topic(key, topic) {
            set_drafts((draft) => {
                const existing = draft[key];
                if (existing === undefined) {
                    draft[key] = {...empty_draft, topic};
                } else {
                    existing.topic = topic;
                }
            });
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
