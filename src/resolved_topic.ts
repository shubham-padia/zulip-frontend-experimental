// Resolved topics, as zulip/zulip's web/src/resolved_topic.ts
// (Apache-2.0). Zulip marks a topic as resolved by prefixing its
// name with a check mark; see https://zulip.com/help/resolve-a-topic.

// The canonical form of the prefix.
export const RESOLVED_TOPIC_PREFIX = "✔ ";

// Any resolved-topic prefix: the canonical one, possibly followed
// by more check marks and spaces, as the server's
// build_message_edit_request removes them.
const RESOLVED_TOPIC_PREFIX_RE = /^✔ [ ✔]*/;

export function is_resolved(topic: string): boolean {
    return topic.startsWith(RESOLVED_TOPIC_PREFIX);
}

export function resolve_name(topic: string): string {
    return RESOLVED_TOPIC_PREFIX + topic;
}

// The unresolved form of the topic; a topic that is not resolved
// stays as it is.
export function unresolve_name(topic: string): string {
    return topic.replace(RESOLVED_TOPIC_PREFIX_RE, "");
}

// The name the topic gets when the user resolves or unresolves it.
export function toggled_resolved_name(topic: string): string {
    return is_resolved(topic) ? unresolve_name(topic) : resolve_name(topic);
}

// The topic split for display into the canonical prefix, or "", and
// the rest. Unlike unresolve_name, different topics never give the
// same parts, so that a list never shows two topics alike.
export function display_parts(topic: string): [string, string] {
    return is_resolved(topic)
        ? [RESOLVED_TOPIC_PREFIX, topic.slice(RESOLVED_TOPIC_PREFIX.length)]
        : ["", topic];
}
