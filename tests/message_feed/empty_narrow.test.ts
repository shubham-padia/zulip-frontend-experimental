import {describe, expect, it} from "vitest";

import type {
    BannerPart,
    EmptyNarrowBanner,
    EmptyNarrowStep,
} from "../../src/message_feed/empty_narrow.ts";
import {empty_narrow_banner} from "../../src/message_feed/empty_narrow.ts";
import type {NarrowCanonicalTerm} from "../../src/narrow_terms.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import type {AppState, Channel} from "../../src/state/types.ts";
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
                    : part.kind === "start_conversation"
                      ? `[${part.text}](start_conversation ${part.message_type})`
                      : `[${part.text}](${part.path})`,
        )
        .join("");
}

function step_text(step: EmptyNarrowStep): string {
    switch (step.kind) {
        case "start_conversation":
            return `start_conversation ${step.message_type}`;
        case "add_subscribers":
        case "describe_channel":
            return `${step.kind} ${String(step.channel_id)}`;
        case "search_public_channels":
            return `search_public_channels ${step.hash}`;
        case "search_messages":
            return `search_messages ${step.query}`;
        case "remove_term":
            return `remove_term ${step.term.operator} ${step.hash}`;
        case "learn_more":
            return `learn_more ${step.path}`;
        default:
            return step.kind;
    }
}

// The banner with its texts and steps as strings, links in Markdown.
function banner(
    narrow: Narrow,
    app_state: AppState = state,
): Pick<EmptyNarrowBanner, "error_page" | "search_words"> & {
    title: string;
    description?: string;
    steps?: string[];
} {
    const {
        title,
        description,
        steps,
        card: _card,
        ...rest
    } = empty_narrow_banner(narrow, app_state);
    return {
        ...rest,
        title: text(title),
        ...(description !== undefined && {description: text(description)}),
        ...(steps.length > 0 && {steps: steps.map((step) => step_text(step))}),
    };
}

const error_page = (narrow: Narrow, app_state: AppState = state): EmptyNarrowBanner["error_page"] =>
    empty_narrow_banner(narrow, app_state).error_page;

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
            steps: ["view_public_channels", "browse_channels"],
        };
        expect(banner({kind: "combined_feed"})).toEqual(combined_feed);
        expect(banner(filter(term("in", "home")))).toEqual(combined_feed);
        expect(banner(filter({operator: "is", operand: "muted", negated: true}))).toEqual(
            combined_feed,
        );
        expect(banner({kind: "channel", channel_id: 9})).toEqual({
            title: "There are no messages here.",
            description: "Why not [start the conversation](start_conversation channel)?",
            steps: ["add_subscribers 9"],
        });
        expect(banner({kind: "topic", channel_id: 9, topic: "x"})).toEqual({
            error_page: "no_messages",
            title: "There are no messages here.",
            description: "Why not [start the conversation](start_conversation channel)?",
        });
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

describe("channels the user may administer", () => {
    const channel_state = (channel: Partial<Channel>): AppState => ({
        ...state,
        channels: {
            9: make_channel({
                can_administer_channel_group: {direct_members: [11], direct_subgroups: []},
                ...channel,
                stream_id: 9,
            }),
        },
    });

    it("offers what a new channel still lacks", () => {
        expect(banner({kind: "channel", channel_id: 9}, channel_state({description: ""}))).toEqual({
            title: "There are no messages here.",
            description: "Why not [start the conversation](start_conversation channel)?",
            steps: ["add_subscribers 9", "describe_channel 9"],
        });
        expect(
            banner({kind: "channel", channel_id: 9}, channel_state({description: "All plans"}))
                .steps,
        ).toEqual(["add_subscribers 9"]);
    });

    it("changes nothing in an archived channel", () => {
        expect(
            banner(
                {kind: "channel", channel_id: 9},
                channel_state({description: "All plans", is_archived: true}),
            ).steps,
        ).toBeUndefined();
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
            description: "Why not [start the conversation](start_conversation channel)?",
            steps: ["add_subscribers 20"],
        });
    });

    it("explains private channels the user may not read", () => {
        const with_private_channel = {
            ...state,
            unsubscribed_channels: {21: make_channel_info({stream_id: 21, invite_only: true})},
        };
        const not_allowed = "You are not allowed to view messages in this private channel.";
        expect(title({kind: "channel", channel_id: 21}, with_private_channel)).toBe(not_allowed);
        // Nor may the user start a conversation in one of its topics.
        expect(title({kind: "topic", channel_id: 21, topic: "x"}, with_private_channel)).toBe(
            not_allowed,
        );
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
                "To view a muted topic, click **show all topics** in the left sidebar, and select one from the list.",
            steps: ["learn_more /help/mute-a-topic"],
        });
    });
});

describe("views", () => {
    it("explains the empty mentions, starred and reactions views", () => {
        expect(banner({kind: "mentions"})).toEqual({
            title: "This view will show messages where you are mentioned.",
            description:
                "To call attention to a message, you can mention a user, a group, topic participants, or all subscribers to a channel. Type @ in the compose box, and choose who you'd like to mention from the list of suggestions.",
            steps: ["learn_more /help/mention-a-user-or-group"],
        });
        expect(banner({kind: "starred"})).toEqual({
            title: "You have no starred messages.",
            description:
                "Starring messages is a good way to keep track of important messages, such as tasks you need to go back to, or useful references. To star a message, hover over a message and click the <star>.",
            steps: ["learn_more /help/star-a-message"],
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
            steps: ["start_conversation dm"],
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
            title: "No search results from your message history.",
            steps: [
                "search_public_channels #narrow/channels/public/-is/starred",
                "learn_more /help/search-for-messages#search-shared-history",
            ],
        });
    });
});

describe("direct messages", () => {
    it("describes empty conversations", () => {
        const dm_title = (user_ids: number[]): string | undefined => title({kind: "dm", user_ids});
        expect(banner({kind: "dm", user_ids: [11]})).toEqual({
            title: "You haven't sent yourself any notes yet!",
            description: "Use this space for personal notes, or to test out Zulip features.",
        });
        expect(banner({kind: "dm", user_ids: [8]})).toEqual({
            title: "You have no direct messages with King Hamlet yet.",
            description: "Why not [start the conversation](start_conversation dm)?",
        });
        expect(banner({kind: "dm", user_ids: [13]})).toEqual({
            title: "You have no direct messages with Former employee.",
        });
        expect(banner({kind: "dm", user_ids: [99]})).toEqual({
            error_page: "not_found",
            title: "This user does not exist!",
            steps: ["recent_conversations"],
        });
        expect(dm_title([8, 99])).toBe("One or more of these users do not exist!");
        expect(banner({kind: "dm", user_ids: [8, 12]})).toEqual({
            title: "You have no direct messages with these users yet.",
            description: "Why not [start the conversation](start_conversation dm)?",
        });
        expect(banner({kind: "dm", user_ids: [8, 13]})).toEqual({
            title: "You have no direct messages with these users.",
        });
    });

    it("explains direct messages the user may not send", () => {
        const steps = ["learn_more /help/restrict-direct-messages"];
        const nobody = {direct_members: [], direct_subgroups: []};
        expect(banner({kind: "dm", user_ids: [8]}, with_dm_groups(nobody))).toEqual({
            title: "Direct messages are disabled in this organization.",
            steps,
        });
        expect(
            banner(
                {kind: "dm", user_ids: [8]},
                with_dm_groups({direct_members: [12], direct_subgroups: []}),
            ),
        ).toEqual({
            title: "This conversation does not include any users who can authorize it.",
            steps,
        });
        const loaded = {
            ...with_dm_groups(everyone, nobody),
            narrows: {"dm:8": make_empty_narrow(), "dm:14": make_empty_narrow()},
        };
        expect(banner({kind: "dm", user_ids: [8]}, loaded)).toEqual({
            title: "You are not allowed to start direct message conversations.",
            steps,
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
    // The link in Zulip's title is a step.
    const history = "No search results from your message history.";

    it("offers to search all public channels when results may be incomplete", () => {
        expect(banner(filter(term("search", "x")))).toEqual({
            title: history,
            steps: [
                "search_public_channels #narrow/channels/public/search/x",
                "learn_more /help/search-for-messages#search-shared-history",
            ],
        });
        expect(banner(filter(term("has", "link")))).toEqual({
            title: history,
            steps: [
                "search_public_channels #narrow/channels/public/has/link",
                "learn_more /help/search-for-messages#search-shared-history",
            ],
        });
        expect(banner(filter(term("search", "x"), term("is", "resolved")))).toEqual({
            title: history,
            steps: [
                "search_public_channels #narrow/channels/public/search/x/is/resolved",
                "remove_term is #narrow/search/x",
                "learn_more /help/search-for-messages#search-shared-history",
            ],
        });
        expect(banner(filter(term("is", "resolved")))).toEqual({
            title: "No topics in your history are marked as resolved.",
            steps: [
                "search_public_channels #narrow/channels/public/is/resolved",
                "learn_more /help/search-for-messages#search-shared-history",
            ],
        });
        expect(banner(filter({operator: "mentions", operand: 8, negated: false}))).toEqual({
            title: "No messages in your message history mention King Hamlet yet.",
            steps: [
                "search_public_channels #narrow/channels/public/mentions/8-King-Hamlet",
                "learn_more /help/search-for-messages#search-shared-history",
            ],
        });
        expect(banner(filter({operator: "mentions", operand: 99, negated: false}))).toEqual({
            error_page: "not_found",
            title: "This user does not exist!",
            steps: ["recent_conversations"],
        });
        expect(banner(filter({operator: "has", operand: "link", negated: true}))).toEqual({
            title: history,
            steps: [
                "search_public_channels #narrow/channels/public/-has/link",
                "learn_more /help/search-for-messages#search-shared-history",
            ],
        });
    });

    it("names the common words the server left out", () => {
        expect(banner(filter(term("search", "The lunch plans")))).toEqual({
            title: history,
            steps: [
                "search_public_channels #narrow/channels/public/search/The.20lunch.20plans",
                "learn_more /help/search-for-messages#search-shared-history",
            ],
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
            steps: ["remove_term channel #narrow/search/a.20b"],
            search_words: [
                {word: "a", is_stop_word: true},
                {word: "b", is_stop_word: false},
            ],
        });
    });

    it("searches channel history and the user's own flags in full", () => {
        expect(banner(filter(term("search", "x"), term("is", "starred")))).toEqual({
            title: "No search results.",
            steps: ["remove_term is #narrow/search/x"],
        });
        expect(banner(filter(term("is", "alerted")))).toEqual({
            title: history,
            steps: ["learn_more /help/search-for-messages#search-shared-history"],
        });
        expect(
            banner(filter({operator: "channel", operand: 9, negated: false}, term("search", "x"))),
        ).toEqual({
            title: "No search results.",
            steps: ["remove_term channel #narrow/search/x"],
        });
        expect(banner(filter(term("channels", "public"), term("search", "x")))).toEqual({
            title: "No search results.",
            steps: ["browse_channels"],
        });
        expect(
            banner(
                filter(
                    {operator: "dm-including", operand: [8], negated: false},
                    term("search", "x"),
                ),
            ),
        ).toEqual({
            title: "No search results.",
            steps: ["remove_term dm-including #narrow/search/x"],
        });
        expect(
            banner(
                filter(
                    {operator: "channel", operand: 9, negated: false},
                    term("search", "x"),
                    sender(8),
                ),
            ),
        ).toEqual({
            title: "No search results.",
            steps: ["remove_term sender #narrow/channel/9-Denmark/search/x", "search_messages x"],
        });
        expect(title(filter(term("in", "all")))).toBe("There are no messages here.");
    });

    it("describes senders", () => {
        expect(banner(filter(sender(8)))).toEqual({
            title: "You haven't received any messages sent by King Hamlet yet.",
            steps: ["search_public_channels #narrow/channels/public/sender/8-King-Hamlet"],
        });
        expect(banner(filter(sender(99)))).toEqual({
            error_page: "not_found",
            title: "This user doesn't exist, or you are not allowed to view any of their messages.",
            steps: ["recent_conversations"],
        });
        expect(banner(filter(sender(11), term("has", "reaction")))).toEqual({
            title: "None of your messages have emoji reactions yet.",
            steps: ["learn_more /help/emoji-reactions"],
        });
    });

    it("falls back for a filter without terms, or with unusual ones", () => {
        expect(banner(filter())).toEqual({
            title: "There are no messages here.",
            steps: ["start_conversation channel"],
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
            steps: ["remove_term channel #narrow/channel/9-Denmark"],
            description:
                "You are searching for messages that belong to more than one channel, which is not possible.",
        });
        expect(banner(filter(term("topic", "a"), term("topic", "b")))).toEqual({
            title: "No search results.",
            steps: ["remove_term topic #narrow/topic/a"],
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
    expect(banner({kind: "topic", channel_id: 9, topic: "x"}, spectator_state)).toEqual({
        error_page: "no_messages",
        title: "There are no messages here.",
    });
    expect(banner({kind: "channel", channel_id: 99}, spectator_state)).toEqual({
        error_page: "not_allowed",
        title: "This is not a publicly accessible conversation.",
        steps: ["learn_more /help/public-access-option"],
    });
});

it("tells links that lead nowhere from views that are empty", () => {
    for (const narrow of [
        {kind: "channel", channel_id: 99},
        {kind: "topic", channel_id: 99, topic: "x"},
        {kind: "dm", user_ids: [99]},
        {kind: "dm", user_ids: [8, 99]},
        filter(sender(99)),
        filter({operator: "mentions", operand: 99, negated: false}),
    ] satisfies Narrow[]) {
        expect(error_page(narrow)).toBe("not_found");
    }
    const private_channel = make_channel_info({stream_id: 21, invite_only: true});
    expect(
        error_page(
            {kind: "channel", channel_id: 21},
            {...state, unsubscribed_channels: {21: private_channel}},
        ),
    ).toBe("not_allowed");
    for (const narrow of [
        {kind: "combined_feed"},
        {kind: "channel", channel_id: 9},
        {kind: "dm", user_ids: [8]},
        {kind: "starred"},
        filter(term("search", "x")),
    ] satisfies Narrow[]) {
        expect(error_page(narrow)).toBeUndefined();
    }
});

it("tells what the card of an empty view is about", () => {
    const card = (narrow: Narrow, app_state: AppState = state): EmptyNarrowBanner["card"] =>
        empty_narrow_banner(narrow, app_state).card;
    expect(card({kind: "dm", user_ids: [8, 12]})).toEqual({kind: "people", user_ids: [8, 12]});
    // Also where the user may not write to them.
    expect(
        card(
            {kind: "dm", user_ids: [8]},
            with_dm_groups({direct_members: [], direct_subgroups: []}),
        ),
    ).toEqual({kind: "people", user_ids: [8]});
    expect(card({kind: "channel", channel_id: 9})).toEqual({kind: "channel", channel_id: 9});
    const terms = [sender(8), term("search", "x")];
    expect(card(filter(...terms))).toEqual({kind: "search", terms});
    for (const narrow of [
        {kind: "combined_feed"},
        {kind: "starred"},
        {kind: "dm", user_ids: [99]},
        {kind: "topic", channel_id: 9, topic: "x"},
        filter(term("is", "unread")),
    ] satisfies Narrow[]) {
        expect(card(narrow)).toBeUndefined();
    }
});
