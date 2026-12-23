// Who sent each loaded message, when and where to, as plain records.
//
// Recent conversations and the suggestions of people, topics and emoji
// go through every loaded message, up to tens of thousands. Reading
// them all from the store each time would make each new message, or the
// first key of a suggestion, slow. Messages rarely change in what is
// kept here, so it is read once, in groups, and a change to a message
// only reads its own group again.

import {createMemo, createRoot, runWithOwner, untrack} from "solid-js";

import {array_compare} from "../util.ts";

import type {AppState, Message} from "./types.ts";

type MessagePlace =
    | {readonly type: "stream"; readonly stream_id: number; readonly topic: string}
    | {readonly type: "private"; readonly recipient_ids: readonly number[]};

export type MessageOutline = MessagePlace & {
    readonly id: number;
    readonly sender_id: number;
    // Seconds since the epoch.
    readonly timestamp: number;
    readonly is_local_echo: boolean;
};

type OutlineState = Pick<AppState, "messages">;

type OutlineGroup = {
    ids: readonly number[];
    outlines: () => readonly MessageOutline[];
    dispose: () => void;
};

// Messages whose ids are in the same range of this size are read
// together. Older history and new messages then come in groups of their
// own, and leave the others as they are.
const GROUP_ID_RANGE = 1024;

function place_of(message: Message): MessagePlace {
    return message.type === "stream"
        ? {type: "stream", stream_id: message.stream_id, topic: message.topic}
        : {type: "private", recipient_ids: [...message.recipient_ids]};
}

export function outline_message(message: Message, place = place_of(message)): MessageOutline {
    const {id, sender_id, timestamp, is_local_echo} = message;
    return {id, sender_id, timestamp, is_local_echo, ...place};
}

function read_outlines(state: OutlineState, ids: readonly number[]): MessageOutline[] {
    const outlines: MessageOutline[] = [];
    for (const id of ids) {
        const message = state.messages[id];
        if (message !== undefined) {
            const place = place_of(message);
            // Untracked, as only a message's place changes. Following
            // every field would take more memory than the messages.
            outlines.push(untrack(() => outline_message(message, place)));
        }
    }
    return outlines;
}

function create_outline_groups(state: OutlineState): () => (readonly MessageOutline[])[] {
    const grouped_ids = createMemo(
        () => {
            const result = new Map<number, number[]>();
            // Object.keys would also ask the store about each key,
            // which takes several times as long.
            for (const key of Reflect.ownKeys(state.messages)) {
                const id = Number(key);
                const index = Math.trunc(id / GROUP_ID_RANGE);
                const ids = result.get(index);
                if (ids === undefined) {
                    result.set(index, [id]);
                } else {
                    ids.push(id);
                }
            }
            return result;
        },
        {lazy: true},
    );
    const groups = new Map<number, OutlineGroup>();
    function read_group(index: number, ids: readonly number[]): readonly MessageOutline[] {
        const kept = groups.get(index);
        if (kept !== undefined && array_compare(kept.ids, ids)) {
            return kept.outlines();
        }
        kept?.dispose();
        const group = runWithOwner(null, () =>
            createRoot((dispose): OutlineGroup => ({
                ids,
                outlines: createMemo(() => read_outlines(state, ids)),
                dispose,
            })),
        );
        groups.set(index, group);
        return group.outlines();
    }
    return createMemo(
        () => {
            const ids_by_index = grouped_ids();
            for (const [index, group] of groups) {
                if (!ids_by_index.has(index)) {
                    group.dispose();
                    groups.delete(index);
                }
            }
            return [...ids_by_index].map(([index, ids]) => read_group(index, ids));
        },
        {lazy: true},
    );
}

const groups_by_state = new WeakMap<OutlineState, () => (readonly MessageOutline[])[]>();

// Every loaded message, in groups whose array stays the same while none
// of its messages change. The state must be the app's store.
export function message_outline_groups(state: OutlineState): (readonly MessageOutline[])[] {
    let groups = groups_by_state.get(state);
    if (groups === undefined) {
        // Without an owner, as they outlast the component that asks
        // first.
        groups = runWithOwner(null, () => createRoot(() => create_outline_groups(state)));
        groups_by_state.set(state, groups);
    }
    return groups();
}

export function message_outlines(state: OutlineState): MessageOutline[] {
    return message_outline_groups(state).flat();
}
