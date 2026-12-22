import type {Realm} from "./state/types.ts";

// A key for a channel's topic. Topics are case-insensitive.
export function topic_key(channel_id: number, topic: string): string {
    return `${channel_id}:${topic.toLowerCase()}`;
}

// How a topic shows: the empty topic under the organization's name
// for it, such as "general chat".
export function topic_display_name(
    topic: string,
    realm: Pick<Realm, "realm_empty_topic_display_name">,
): string {
    return topic === "" ? realm.realm_empty_topic_display_name : topic;
}
