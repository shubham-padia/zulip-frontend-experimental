import {$t} from "./i18n.ts";
import type {Realm} from "./state/types.ts";

type TopicNameRealm = Pick<Realm, "realm_empty_topic_display_name">;

// A key for a channel's topic. Topics are case-insensitive.
export function topic_key(channel_id: number, topic: string): string {
    return `${channel_id}:${topic.toLowerCase()}`;
}

// How a topic shows: the empty topic under the organization's name
// for it, such as "general chat".
export function get_final_topic_display_name(topic_name: string, realm: TopicNameRealm): string {
    if (topic_name === "") {
        // The server's name for it, which is not translated.
        if (realm.realm_empty_topic_display_name === "general chat") {
            return $t({defaultMessage: "general chat"});
        }
        return realm.realm_empty_topic_display_name;
    }
    return topic_name;
}

// Where the empty topic is not allowed, neither are "(no topic)" and
// the name the empty topic is shown with.
export function is_topic_name_considered_empty(topic: string, realm: TopicNameRealm): boolean {
    const trimmed = topic.trim();
    return (
        trimmed === "" ||
        trimmed === "(no topic)" ||
        trimmed === get_final_topic_display_name("", realm)
    );
}
