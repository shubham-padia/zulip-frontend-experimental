// Builders for the state of a narrow with loaded messages.

import type {Narrow} from "../../src/narrow_url.ts";
import {narrow_key} from "../../src/state/narrow_key.ts";
import type {AppState, Message, NarrowMessages} from "../../src/state/types.ts";

import {make_app_state} from "./app_state.ts";

export function make_narrow_messages(fields: Partial<NarrowMessages> = {}): NarrowMessages {
    return {
        message_ids: [],
        found_oldest: true,
        found_newest: true,
        loading: false,
        failed: false,
        ...fields,
    };
}

// State with `messages` loaded for `narrow`, oldest first.
export function make_feed_state(
    narrow: Narrow,
    messages: Message[],
    options: {fields?: Partial<NarrowMessages>; state?: AppState} = {},
): AppState {
    const {fields = {}, state = make_app_state()} = options;
    return {
        ...state,
        messages: {
            ...state.messages,
            ...Object.fromEntries(messages.map((message) => [message.id, message])),
        },
        narrows: {
            ...state.narrows,
            [narrow_key(narrow)]: make_narrow_messages({
                message_ids: messages.map((message) => message.id),
                ...fields,
            }),
        },
    };
}
