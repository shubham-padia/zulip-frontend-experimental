import type {Narrow} from "../narrow_url.ts";

// A stable string for a narrow, to key per-narrow state.
export function narrow_key(narrow: Narrow): string {
    switch (narrow.kind) {
        case "combined_feed":
        case "mentions":
        case "starred":
        case "my_reactions":
            return narrow.kind;
        case "channel":
            return `channel:${narrow.channel_id}`;
        case "topic":
            return `topic:${narrow.channel_id}:${narrow.topic.toLowerCase()}`;
        case "dm":
            return `dm:${narrow.user_ids.join(",")}`;
    }
    return `filter:${JSON.stringify(narrow.terms)}`;
}
