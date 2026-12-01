// Links to a message, as the web app's
// hash_util.by_conversation_and_time_url: the message's conversation,
// near the message.

import type {NarrowUrlContext} from "./narrow_url.ts";
import {encode_hash_component, narrow_to_hash} from "./narrow_url.ts";
import type {Message} from "./state/types.ts";

// The hash of a link to the message, such as
// "#narrow/channel/9-Denmark/topic/lunch/near/30". A direct message
// link names every participant, as the web app's pm_perma_link.
export function message_hash(message: Message, context: NarrowUrlContext): string {
    const near = `/near/${encode_hash_component(String(message.id))}`;
    if (message.type === "stream") {
        return (
            narrow_to_hash(
                {kind: "topic", channel_id: message.stream_id, topic: message.topic},
                context,
            ) + near
        );
    }
    const suffix = message.recipient_ids.length >= 3 ? "group" : "dm";
    return `#narrow/dm/${message.recipient_ids.join(",")}-${suffix}${near}`;
}

// The full URL of a link to the message, on the organization's
// Zulip server, as the web app's realm.realm_url + "/" + hash.
export function message_url(
    message: Message,
    context: NarrowUrlContext,
    realm_url: string,
): string {
    return `${realm_url.replace(/\/$/, "")}/${message_hash(message, context)}`;
}
