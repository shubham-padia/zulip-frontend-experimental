import {describe, expect, it} from "vitest";

import type {BannerPart, EmptyNarrowBanner} from "../../src/message_feed/empty_narrow.ts";
import {empty_narrow_banner} from "../../src/message_feed/empty_narrow.ts";
import type {NarrowCanonicalTerm} from "../../src/narrow_terms.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state, make_empty_narrow} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_user} from "../fixtures/example_user.ts";
import {make_narrow_messages} from "../fixtures/feed_state.ts";

const everyone = {direct_members: [8, 11, 12, 13], direct_subgroups: []};
const state = make_app_state({
    realm: {
        ...make_app_state().realm,
        realm_direct_message_permission_group: everyone,
        realm_direct_message_initiator_group: everyone,
    },
    users: {
        ...make_app_state().users,
        13: make_user({user_id: 13, full_name: "Former employee", is_active: false}),
        14: make_user({user_id: 14, full_name: "Bot", is_bot: true}),
    },
});

// The state with direct message permissions set to these groups.
function with_dm_groups(
    permission: {direct_members: number[]; direct_subgroups: number[]},
    initiator: {direct_members: number[]; direct_subgroups: number[]} = everyone,
): AppState {
    return {
        ...state,
        realm: {
            ...state.realm,
            realm_direct_message_permission_group: permission,
            realm_direct_message_initiator_group: initiator,
        },
    };
}

function text(parts: BannerPart[]): string {
    return parts
        .map((part) =>
            typeof part === "string"
                ? part
                : part.kind === "star_icon"
                  ? "<star>"
                  : part.kind === "bold"
                    ? `**${part.text}**`
                    : part.kind === "help_link"
                      ? `[${part.text}](${part.path})`
                      : part.kind === "narrow_link"
                        ? `[${part.text}](${part.hash})`
                        : `[${part.text}](compose:${part.message_type})`,
        )
        .join("");
}

// The banner with its texts as strings, links in Markdown.
function banner(
    narrow: Narrow,
    app_state: AppState = state,
): Omit<EmptyNarrowBanner, "title" | "description"> & {title: string; description?: string} {
    const {title, description, ...rest} = empty_narrow_banner(narrow, app_state);
    return {
        ...rest,
        title: text(title),
        ...(description !== undefined && {description: text(description)}),
    };
}

function term(
    operator: "is" | "has" | "in" | "channels" | "search" | "topic",
    operand: string,
): NarrowCanonicalTerm {
    return {operator, operand, negated: false};
}

const sender = (operand: number): NarrowCanonicalTerm => ({
    operator: "sender",
    operand,
    negated: false,
});

const filter = (...terms: NarrowCanonicalTerm[]): Narrow => ({kind: "filter", terms});

const title = (narrow: Narrow, app_state: AppState = state): string | undefined =>
    banner(narrow, app_state).title;

describe("channel narrows and the combined feed", () => {
    it("describes empty channels and topics", () => {
        const combined_feed = {
            title: "There are no messages in your combined feed.",
            description:
                "Would you like to [view messages in all public channels](#narrow/channels/public)?",
        };
        expect(banner({kind: "combined_feed"})).toEqual(combined_feed);
        expect(banner(filter(term("in", "home")))).toEqual(combined_feed);
        expect(banner(filter({operator: "is", operand: "muted", negated: true}))).toEqual(
            combined_feed,
        );
        expect(banner({kind: "channel", channel_id: 9})).toEqual({
            title: "There are no messages here.",
            description: "Why not [start the conversation](compose:channel)?",
        });
        expect(title({kind: "topic", channel_id: 9, topic: "x"})).toBe(
            "There are no messages here.",
        );
        expect(
            title(
                {kind: "channel", channel_id: 20},
                {...state, unsubscribed_channels: {20: make_channel_info({stream_id: 20})}},
            ),
        ).toBe("There are no messages here.");
        expect(title({kind: "channel", channel_id: 99})).toBe(
            "This channel doesn't exist, or you are not allowed to view it.",
        );
        expect(title({kind: "topic", channel_id: 99, topic: "x"})).toBe(
            "This channel doesn't exist, or you are not allowed to view it.",
        );
        expect(banner(filter(term("channels", "public")))).toEqual({
            title: "There are no messages here.",
        });
    });
});

describe("channels the user is not subscribed to", () => {
    it("offers to start the conversation in a channel the user may join", () => {
        expect(
            banner(
                {kind: "channel", channel_id: 20},
                {...state, unsubscribed_channels: {20: make_channel_info({stream_id: 20})}},
            ),
        ).toEqual({
            title: "There are no messages here.",
            description: "Why not [start the conversation](compose:channel)?",
        });
    });

    it("explains private channels the user may not read", () => {
        expect(
            title(
                {kind: "channel", channel_id: 21},
                {
                    ...state,
                    unsubscribed_channels: {
                        21: make_channel_info({stream_id: 21, invite_only: true}),
                    },
                },
            ),
        ).toBe("You are not allowed to view messages in this private channel.");
    });

    it("explains public channels a guest may not read", () => {
        expect(
            title(
                {kind: "channel", channel_id: 20},
                {
                    ...state,
                    users: {...state.users, 11: make_user({user_id: 11, is_guest: true})},
                    unsubscribed_channels: {20: make_channel_info({stream_id: 20})},
                },
            ),
        ).toBe("This channel doesn't exist, or you are not allowed to view it.");
    });
});

describe("archived channels", () => {
    it("explains them as the channels they were", () => {
        const archived = (channel: ReturnType<typeof make_channel_info>): AppState => ({
            ...state,
            archived_channels: {[channel.stream_id]: channel},
        });
        expect(
            title(
                {kind: "channel", channel_id: 20},
                archived(make_channel({stream_id: 20, is_archived: true})),
            ),
        ).toBe("There are no messages here.");
        expect(
            title(
                {kind: "channel", channel_id: 21},
                archived(make_channel_info({stream_id: 21, is_archived: true})),
            ),
        ).toBe("There are no messages here.");
        expect(
            title(
                {kind: "channel", channel_id: 22},
                archived(make_channel_info({stream_id: 22, invite_only: true, is_archived: true})),
            ),
        ).toBe("You are not allowed to view messages in this private channel.");
    });
});

describe("channels with only muted topics", () => {
    it("explains why the channel looks empty", () => {
        expect(
            banner(
                {kind: "channel", channel_id: 9},
                {...state, narrows: {"channel:9": make_narrow_messages({message_ids: [1]})}},
            ),
        ).toEqual({
            title: "You have muted all the topics in this channel.",
            description:
                "To view a muted topic, click **show all topics** in the left sidebar, and select one from the list. [Learn more](/help/mute-a-topic)",
        });
    });
});

describe("views", () => {
    it("explains the empty mentions, starred and reactions views", () => {
        expect(banner({kind: "mentions"})).toEqual({
            title: "This view will show messages where you are mentioned.",
            description:
                "To call attention to a message, you can mention a user, a group, topic participants, or all subscribers to a channel. Type @ in the compose box, and choose who you'd like to mention from the list of suggestions. [Learn more](/help/mention-a-user-or-group)",
            icon: "mentioned",
        });
        expect(banner({kind: "starred"})).toEqual({
            title: "You have no starred messages.",
            description:
                "Starring messages is a good way to keep track of important messages, such as tasks you need to go back to, or useful references. To star a message, hover over a message and click the <star>. [Learn more](/help/star-a-message)",
            icon: "starred",
        });
        expect(title({kind: "my_reactions"})).toBe(
            "None of your messages have emoji reactions yet.",
        );
        expect(banner(filter(term("is", "starred")))).toEqual(banner({kind: "starred"}));
        expect(banner(filter(term("is", "mentioned")))).toEqual(banner({kind: "mentions"}));
    });

    it("offers to start a direct message conversation in an empty is:dm view", () => {
        expect(banner(filter(term("is", "dm")))).toEqual({
            title: "You have no direct messages yet!",
            icon: "direct_message",
            description: "Why not [start the conversation](compose:dm)?",
        });
    });

    it.each([
        ["dm", "You have no direct messages yet!"],
        ["unread", "You have no unread messages!"],
        ["followed", "You aren't following any topics."],
        ["muted", "You have no messages in muted topics and channels."],
    ])("says what an empty is:%s view would show", (operand, expected) => {
        expect(title(filter(term("is", operand)))).toBe(expected);
    });

    it("gives a negated term no text of its own", () => {
        expect(banner(filter({operator: "is", operand: "starred", negated: true}))).toEqual({
            title: "No search results from [your message history](/help/search-for-messages#search-shared-history).",
            icon: "search",
            public_search_hash: "#narrow/channels/public/-is/starred",
        });
    });
});

describe("direct messages", () => {
    it("describes empty conversations", () => {
        const dm_title = (user_ids: number[]): string | undefined => title({kind: "dm", user_ids});
        expect(banner({kind: "dm", user_ids: [11]})).toEqual({
            title: "You haven't sent yourself any notes yet!",
            icon: "direct_message",
            description: "Use this space for personal notes, or to test out Zulip features.",
        });
        expect(banner({kind: "dm", user_ids: [8]})).toEqual({
            title: "You have no direct messages with King Hamlet yet.",
            icon: "direct_message",
            description: "Why not [start the conversation](compose:dm)?",
        });
        expect(banner({kind: "dm", user_ids: [13]})).toEqual({
            title: "You have no direct messages with Former employee.",
            icon: "direct_message",
        });
        expect(dm_title([99])).toBe("This user does not exist!");
        expect(dm_title([8, 99])).toBe("One or more of these users do not exist!");
        expect(banner({kind: "dm", user_ids: [8, 12]})).toEqual({
            title: "You have no direct messages with these users yet.",
            icon: "direct_message",
            description: "Why not [start the conversation](compose:dm)?",
        });
        expect(banner({kind: "dm", user_ids: [8, 13]})).toEqual({
            title: "You have no direct messages with these users.",
            icon: "direct_message",
        });
    });

    it("explains direct messages the user may not send", () => {
        const learn_more = "[Learn more.](/help/restrict-direct-messages)";
        const nobody = {direct_members: [], direct_subgroups: []};
        expect(banner({kind: "dm", user_ids: [8]}, with_dm_groups(nobody))).toEqual({
            title: "Direct messages are disabled in this organization.",
            icon: "direct_message",
            description: learn_more,
        });
        expect(
            banner(
                {kind: "dm", user_ids: [8]},
                with_dm_groups({direct_members: [12], direct_subgroups: []}),
            ),
        ).toEqual({
            title: "This conversation does not include any users who can authorize it.",
            icon: "direct_message",
            description: learn_more,
        });
        const loaded = {
            ...with_dm_groups(everyone, nobody),
            narrows: {"dm:8": make_empty_narrow(), "dm:14": make_empty_narrow()},
        };
        expect(banner({kind: "dm", user_ids: [8]}, loaded)).toEqual({
            title: "You are not allowed to start direct message conversations.",
            icon: "direct_message",
            description: learn_more,
        });
        expect(title({kind: "dm", user_ids: [14]}, loaded)).toBe(
            "You have no direct messages with Bot yet.",
        );
        expect(title({kind: "dm", user_ids: [11]}, with_dm_groups(nobody, nobody))).toBe(
            "You haven't sent yourself any notes yet!",
        );
        const including = filter({operator: "dm-including", operand: [8], negated: false});
        expect(title(including, with_dm_groups(nobody))).toBe(
            "Direct messages are disabled in this organization.",
        );
        // Another conversation with the user may have messages.
        expect(title(including, with_dm_groups(everyone, nobody))).toBe(
            "You have no direct messages including King Hamlet yet.",
        );
    });

    it("describes empty dm-including narrows", () => {
        const including = (operand: number[]): string | undefined =>
            title(filter({operator: "dm-including", operand, negated: false}));
        expect(including([99])).toBe("This user does not exist!");
        expect(including([8, 99])).toBe("One or more of these users do not exist!");
        expect(including([11])).toBe("You don't have any direct message conversations yet.");
        expect(including([8, 12])).toBe(
            "You have no direct messages including King Hamlet, Othello, the Moor of Venice yet.",
        );
    });
});

describe("searches", () => {
    const history =
        "No search results from [your message history](/help/search-for-messages#search-shared-history).";

    it("offers to search all public channels when results may be incomplete", () => {
        expect(banner(filter(term("search", "x")))).toEqual({
            title: history,
            icon: "search",
            public_search_hash: "#narrow/channels/public/search/x",
        });
        expect(banner(filter(term("has", "link")))).toEqual({
            title: history,
            icon: "search",
            public_search_hash: "#narrow/channels/public/has/link",
        });
        expect(banner(filter(term("search", "x"), term("is", "resolved")))).toEqual({
            title: history,
            icon: "search",
            public_search_hash: "#narrow/channels/public/search/x/is/resolved",
        });
        expect(banner(filter(term("is", "resolved")))).toEqual({
            title: "No topics in [your history](/help/search-for-messages#search-shared-history) are marked as resolved.",
            public_search_hash: "#narrow/channels/public/is/resolved",
        });
        expect(banner(filter({operator: "mentions", operand: 8, negated: false}))).toEqual({
            title: "No messages in [your message history](/help/search-for-messages#search-shared-history) mention King Hamlet yet.",
            public_search_hash: "#narrow/channels/public/mentions/8-King-Hamlet",
        });
        expect(title(filter({operator: "mentions", operand: 99, negated: false}))).toBe(
            "This user does not exist!",
        );
        expect(banner(filter({operator: "has", operand: "link", negated: true}))).toEqual({
            title: history,
            icon: "search",
            public_search_hash: "#narrow/channels/public/-has/link",
        });
    });

    it("names the common words the server left out", () => {
        expect(banner(filter(term("search", "The lunch plans")))).toEqual({
            title: history,
            icon: "search",
            public_search_hash: "#narrow/channels/public/search/The.20lunch.20plans",
            search_words: [
                {word: "The", is_stop_word: true},
                {word: "lunch", is_stop_word: false},
                {word: "plans", is_stop_word: false},
            ],
        });
        expect(
            banner(
                filter({operator: "channel", operand: 99, negated: false}, term("search", "a b")),
            ),
        ).toEqual({
            title: "No search results.",
            icon: "search",
            search_words: [
                {word: "a", is_stop_word: true},
                {word: "b", is_stop_word: false},
            ],
        });
    });

    it("searches channel history and the user's own flags in full", () => {
        expect(banner(filter(term("search", "x"), term("is", "starred")))).toEqual({
            title: "No search results.",
            icon: "search",
        });
        expect(banner(filter(term("is", "alerted")))).toEqual({title: history, icon: "search"});
        expect(
            banner(filter({operator: "channel", operand: 9, negated: false}, term("search", "x"))),
        ).toEqual({title: "No search results.", icon: "search"});
        expect(banner(filter(term("channels", "public"), term("search", "x")))).toEqual({
            title: "No search results.",
            icon: "search",
        });
        expect(
            banner(
                filter(
                    {operator: "dm-including", operand: [8], negated: false},
                    term("search", "x"),
                ),
            ),
        ).toEqual({title: "No search results.", icon: "search"});
        expect(title(filter(term("in", "all")))).toBe("There are no messages here.");
    });

    it("describes senders", () => {
        expect(banner(filter(sender(8)))).toEqual({
            title: "You haven't received any messages sent by King Hamlet yet.",
            public_search_hash: "#narrow/channels/public/sender/8-King-Hamlet",
        });
        expect(title(filter(sender(99)))).toBe(
            "This user doesn't exist, or you are not allowed to view any of their messages.",
        );
        expect(banner(filter(sender(11), term("has", "reaction")))).toEqual({
            title: "None of your messages have emoji reactions yet.",
            description: "Learn more about emoji reactions [here](/help/emoji-reactions).",
        });
    });

    it("falls back for a filter without terms, or with unusual ones", () => {
        expect(banner(filter())).toEqual({
            title: "There are no messages here.",
            description: "Why not [start the conversation](compose:channel)?",
        });
        expect(title(filter(term("is", "alerted")))).toMatch(/^No search results from/);
        expect(title(filter(term("is", "unread"), term("has", "link")))).toBe("No search results.");
    });

    it("explains impossible searches", () => {
        expect(
            banner(
                filter(
                    {operator: "channel", operand: 9, negated: false},
                    {operator: "channel", operand: 10, negated: false},
                ),
            ),
        ).toEqual({
            title: "No search results.",
            icon: "search",
            description:
                "You are searching for messages that belong to more than one channel, which is not possible.",
        });
        expect(banner(filter(term("topic", "a"), term("topic", "b")))).toEqual({
            title: "No search results.",
            icon: "search",
            description:
                "You are searching for messages that belong to more than one topic, which is not possible.",
        });
        expect(banner(filter(sender(8), sender(11))).description).toBe(
            "You are searching for messages that are sent by more than one person, which is not possible.",
        );
    });
});

it("offers spectators nothing that takes an account", () => {
    const spectator_state = {...state, is_spectator: true};
    expect(banner({kind: "combined_feed"}, spectator_state)).toEqual({
        title: "There are no messages in your combined feed.",
    });
    expect(banner({kind: "channel", channel_id: 9}, spectator_state)).toEqual({
        title: "There are no messages here.",
    });
    expect(banner({kind: "channel", channel_id: 99}, spectator_state)).toEqual({
        title: "This is not a [publicly accessible](/help/public-access-option) conversation.",
    });
});
