import type {NarrowTermContext} from "../../src/narrow_terms.ts";

// A context that knows one channel and two people.
export const search_term_context: NarrowTermContext = {
    channel_name: (channel_id) => (channel_id === 9 ? "Denmark" : undefined),
    channel_id_by_name: (name) => (name === "Denmark" ? 9 : undefined),
    channel_id_by_old_name: () => undefined,
    user_full_name: (user_id) => (user_id === 8 || user_id === 11 ? `User ${user_id}` : undefined),
    user_id_by_email_or_name: () => undefined,
    current_user_id: 11,
};
