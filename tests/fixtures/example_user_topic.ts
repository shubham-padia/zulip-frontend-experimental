// Example policies for topics, as AppState keeps them.

import type {AppState, VisibilityPolicy} from "../../src/state/types.ts";

// By channel id, then by topic in lower case.
export function make_user_topics(
    policies: Record<number, Record<string, VisibilityPolicy>>,
): AppState["user_topics"] {
    return Object.fromEntries(
        Object.entries(policies).map(([channel_id, topics]) => [
            channel_id,
            Object.fromEntries(
                Object.entries(topics).map(([topic_name, visibility_policy]) => [
                    topic_name,
                    {topic_name, last_updated: 1_764_000_000, visibility_policy},
                ]),
            ),
        ]),
    );
}
