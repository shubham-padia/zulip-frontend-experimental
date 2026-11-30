import type {Narrow} from "../narrow_url.ts";

// Where a message typed in the compose box goes. For a channel,
// topic is what the topic field starts with; the user can change
// it, as in the Zulip web app.
export type ComposeRecipient =
    | {kind: "channel"; channel_id: number; topic: string}
    | {kind: "dm"; user_ids: number[]}
    // The combined feed has no single conversation to reply to.
    | {kind: "none"};

export function compose_recipient(narrow: Narrow): ComposeRecipient {
    switch (narrow.kind) {
        case "combined_feed":
            return {kind: "none"};
        case "channel":
            return {kind: "channel", channel_id: narrow.channel_id, topic: ""};
        case "topic":
            return {kind: "channel", channel_id: narrow.channel_id, topic: narrow.topic};
    }
    return {kind: "dm", user_ids: narrow.user_ids};
}
