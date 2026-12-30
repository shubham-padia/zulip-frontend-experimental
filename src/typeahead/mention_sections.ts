// The sections in which the compose box suggests whom to mention: the
// people of the conversation first, then others, then groups and
// wildcard mentions. Within a section they keep Zulip's order.

import {$t} from "../i18n.ts";
import type {ChannelSubscribers} from "../state/types.ts";
import {topic_key} from "../topics.ts";
import {remove_diacritics} from "../util.ts";

import type {GroupItem, PersonItem, Recency} from "./people_ranking.ts";
import {MAX_ITEMS, group_matching_names} from "./people_ranking.ts";
import {query_matches_email, query_matches_full_name} from "./person_suggestions.ts";
import {triage_raw} from "./typeahead.ts";

// In the order in which the sections come. As in Zulip's ranking, people
// come before groups, and groups before bots.
const section_order = [
    // Exactly the name that was typed, where that would not come first.
    "exact",
    // Those who wrote in the topic.
    "topic",
    // The recipients of a direct message.
    "conversation",
    "subscribers",
    // People, where the client does not know more about them.
    "people",
    "not_subscribed",
    "groups",
    "bots",
    // Those whose name has no word that starts with what was typed, but
    // has it in a word, or in their email or profile.
    "other_matches",
] as const;

export type MentionSection = (typeof section_order)[number];

// Where the message goes.
export type MentionTarget = {
    stream_id: number | undefined;
    topic: string | undefined;
    dm_user_ids: readonly number[] | undefined;
    // Undefined until they are loaded.
    subscribers: ChannelSubscribers | undefined;
};

export type SectionedMention = {
    item: PersonItem | GroupItem;
    section: MentionSection;
    // Whether the name alone does not tell enough: someone else in the
    // list has the same one, or it is the email that matches.
    needs_email: boolean;
};

function get_names(item: PersonItem | GroupItem): string[] {
    switch (item.type) {
        case "user":
            // "adam" also finds "Ądam".
            return [item.user.full_name, remove_diacritics(item.user.full_name)];
        case "broadcast":
            return [item.name];
        case "user_group":
            return group_matching_names(item.group);
    }
    return [];
}

// The people of the conversation, as far as they are known.
export function get_conversation_user_ids(
    target: Pick<MentionTarget, "stream_id" | "topic" | "dm_user_ids">,
    recency: Pick<Recency, "topic_senders">,
): ReadonlySet<number> {
    const {stream_id, topic = "", dm_user_ids} = target;
    if (stream_id === undefined) {
        return new Set(dm_user_ids);
    }
    return new Set(recency.topic_senders.get(topic_key(stream_id, topic))?.keys());
}

// Divides suggestions, which come best first, into sections, and
// keeps MAX_ITEMS of them, the people of the conversation before others.
export function section_mentions(
    ranked: readonly (PersonItem | GroupItem)[],
    query: string,
    target: MentionTarget,
    conversation_user_ids: ReadonlySet<number>,
): SectionedMention[] {
    const {stream_id, subscribers} = target;
    const other_matches = new Set(triage_raw(query, ranked, get_names).no_matches);
    const get_section = (item: PersonItem | GroupItem): MentionSection => {
        if (other_matches.has(item)) {
            return "other_matches";
        }
        if (item.type !== "user") {
            return "groups";
        }
        const {user_id, is_bot} = item.user;
        if (is_bot) {
            return "bots";
        }
        if (conversation_user_ids.has(user_id)) {
            return stream_id === undefined ? "conversation" : "topic";
        }
        if (stream_id === undefined || subscribers?.status !== "loaded") {
            return "people";
        }
        return subscribers.subscribed[user_id] === true ? "subscribers" : "not_subscribed";
    };
    const is_in_conversation = (item: PersonItem | GroupItem): boolean =>
        item.type === "user" && conversation_user_ids.has(item.user.user_id);
    const kept = [
        ...ranked.filter((item) => is_in_conversation(item)),
        ...ranked.filter((item) => !is_in_conversation(item)),
    ].slice(0, MAX_ITEMS);

    const in_order = kept
        .map((item) => ({item, section: get_section(item)}))
        .toSorted((a, b) => section_order.indexOf(a.section) - section_order.indexOf(b.section));
    // Someone who has exactly the name that was typed comes first. A
    // wildcard does so only where it is the best match, as "@all" may
    // also be the start of the name of someone in the channel.
    const is_exact = (item: PersonItem | GroupItem): boolean =>
        get_names(item).some((name) => name.toLowerCase() === query.toLowerCase()) &&
        (item.type !== "broadcast" || item === ranked[0]);
    const mentions =
        in_order[0] === undefined || is_exact(in_order[0].item)
            ? in_order
            : [
                  ...in_order
                      .filter(({item}) => is_exact(item))
                      .map(({item}) => ({item, section: "exact" as const})),
                  ...in_order.filter(({item}) => !is_exact(item)),
              ];

    const name_counts = new Map<string, number>();
    for (const {item} of mentions) {
        if (item.type === "user") {
            const {full_name} = item.user;
            name_counts.set(full_name, (name_counts.get(full_name) ?? 0) + 1);
        }
    }
    return mentions.map(({item, section}) => ({
        item,
        section,
        needs_email:
            item.type === "user" &&
            (name_counts.get(item.user.full_name)! > 1 ||
                (!query_matches_full_name(query, item.user) &&
                    query_matches_email(query, item.user))),
    }));
}

export function mention_section_title(
    section: MentionSection,
    options: {
        channel_name: string | undefined;
        // Whether a section with the people of the conversation is shown.
        has_conversation: boolean;
    },
): string {
    const channel_name = options.channel_name ?? "";
    switch (section) {
        case "exact":
            return $t({defaultMessage: "Exact match"});
        case "topic":
            return $t({defaultMessage: "In this topic"});
        case "conversation":
            return $t({defaultMessage: "In this conversation"});
        case "subscribers":
            return options.has_conversation
                ? $t({defaultMessage: "Others in #{channel_name}"}, {channel_name})
                : $t({defaultMessage: "In #{channel_name}"}, {channel_name});
        case "people":
            return options.has_conversation
                ? $t({defaultMessage: "Others"})
                : $t({defaultMessage: "People"});
        case "groups":
            return $t({defaultMessage: "Groups"});
        case "bots":
            return $t({defaultMessage: "Bots"});
        case "other_matches":
            return $t({defaultMessage: "Other matches"});
        case "not_subscribed":
            return $t({defaultMessage: "Not in #{channel_name}"}, {channel_name});
    }
    return "";
}
