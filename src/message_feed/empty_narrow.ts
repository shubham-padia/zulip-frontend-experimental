// What an empty narrow says, as zulip/zulip's pick_empty_narrow_banner
// in web/src/narrow_banner.ts (Apache-2.0).

import {
    can_change_permissions_requiring_metadata_access,
    can_subscribe_others,
    can_toggle_subscription,
} from "../channels/channel_permissions.ts";
import {check_dm_permissions_and_get_error_string} from "../compose/compose_validate.ts";
import {$t, $t_parts} from "../i18n.ts";
import type {NarrowCanonicalTerm} from "../narrow_terms.ts";
import {sorted_term_types} from "../narrow_terms.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_to_hash, narrow_to_terms} from "../narrow_url.ts";
import {find_channel, is_subscribed} from "../state/channel_info.ts";
import {narrow_key} from "../state/narrow_key.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";

// A piece of a banner's text: plain text, or what Zulip's message
// marks up with a tag.
export type BannerPart =
    | string
    // A page that the server serves, such as of the help center.
    | {kind: "help_link"; path: string; text: string}
    | {kind: "bold"; text: string}
    // Opens the compose box to the narrow's conversation.
    | {kind: "start_conversation"; message_type: "channel" | "dm"; text: string}
    | {kind: "star_icon"};

// What the user could do next. The web app has these as links in the
// text.
export type EmptyNarrowStep =
    // Opens the compose box to the narrow's conversation.
    | {kind: "start_conversation"; message_type: "channel" | "dm"}
    | {kind: "add_subscribers"; channel_id: number}
    | {kind: "describe_channel"; channel_id: number}
    // The same search in all public channels, for a narrow whose
    // results may leave out the history of channels the user joined
    // late or never joined.
    | {kind: "search_public_channels"; hash: string}
    | {kind: "search_messages"; query: string}
    // The search without the last of its filters.
    | {kind: "remove_term"; term: NarrowCanonicalTerm; hash: string}
    | {kind: "view_public_channels"}
    | {kind: "browse_channels"}
    | {kind: "recent_conversations"}
    | {kind: "learn_more"; path: string};

// Why there is nothing behind a link, which the view then says in the
// middle, as an error page.
export type ErrorPageKind = "no_messages" | "not_found" | "not_allowed";

// What a view without messages is about, which it then shows as a card
// in the middle: the people of a conversation, a channel, or what was
// searched for.
export type EmptyNarrowCard =
    | {kind: "people"; user_ids: readonly number[]}
    | {kind: "channel"; channel_id: number}
    | {kind: "search"; terms: readonly NarrowCanonicalTerm[]};

export type SearchWord = {word: string; is_stop_word: boolean};

export type EmptyNarrowBanner = {
    error_page?: ErrorPageKind;
    card?: EmptyNarrowCard;
    title: BannerPart[];
    description?: BannerPart[];
    steps: EmptyNarrowStep[];
    // The words of a search the server partly ignored, marking the
    // stop words it left out.
    search_words?: SearchWord[];
};

// A banner as the web app picks it, before the narrow's search in all
// public channels is added when it shows the action.
type PickedBanner = Omit<EmptyNarrowBanner, "steps"> & {
    steps?: EmptyNarrowStep[];
    show_action?: boolean;
};

type BannerContext = {
    state: AppState;
    // Whether the narrow's results may be incomplete, as the web
    // app's should_show_search_shared_history_action.
    show_search_shared_history: boolean;
    // Whether the narrow has messages the feed leaves out, as those
    // of muted topics.
    has_hidden_messages: boolean;
};

type Chunks = (string | BannerPart)[];

function text_of(chunks: Chunks): string {
    return chunks
        .map((chunk) => (typeof chunk === "string" ? chunk : "text" in chunk ? chunk.text : ""))
        .join("");
}

export function help_link(path: string): (chunks: Chunks) => BannerPart {
    return (chunks) => ({kind: "help_link", path, text: text_of(chunks)});
}

// A text that ends with a link to learn more, which becomes a step.
function with_learn_more(parts: BannerPart[]): Pick<PickedBanner, "description" | "steps"> {
    const link = parts.at(-1);
    if (typeof link !== "object" || link.kind !== "help_link") {
        return {description: parts};
    }
    return {
        // The text ends with the space before the link.
        description: parts
            .slice(0, -1)
            .map((part, i) =>
                typeof part === "string" && i === parts.length - 2 ? part.trimEnd() : part,
            ),
        steps: [{kind: "learn_more", path: link.path}],
    };
}

// A paragraph tag, which the feed's own paragraph replaces.
function paragraph(chunks: Chunks): BannerPart {
    return text_of(chunks);
}

function starred_banner(): PickedBanner {
    return {
        title: [$t({defaultMessage: "You have no starred messages."})],
        ...with_learn_more(
            $t_parts<BannerPart>(
                {
                    defaultMessage:
                        "Starring messages is a good way to keep track of important messages, such as tasks you need to go back to, or useful references. To star a message, hover over a message and click the <star-icon></star-icon>. <z-link>Learn more</z-link>",
                },
                {
                    "star-icon": () => ({kind: "star_icon"}),
                    "z-link": help_link("/help/star-a-message"),
                },
            ),
        ),
    };
}

function mentions_banner(): PickedBanner {
    return {
        title: [$t({defaultMessage: "This view will show messages where you are mentioned."})],
        ...with_learn_more(
            $t_parts<BannerPart>(
                {
                    defaultMessage:
                        "To call attention to a message, you can mention a user, a group, topic participants, or all subscribers to a channel. Type @ in the compose box, and choose who you'd like to mention from the list of suggestions. <z-link>Learn more</z-link>",
                },
                {"z-link": help_link("/help/mention-a-user-or-group")},
            ),
        ),
    };
}

function muted_topics_banner(): PickedBanner {
    return {
        title: [$t({defaultMessage: "You have muted all the topics in this channel."})],
        ...with_learn_more(
            $t_parts<BannerPart>(
                {
                    defaultMessage:
                        "To view a muted topic, click <b>show all topics</b> in the left sidebar, and select one from the list. <z-link>Learn more</z-link>",
                },
                {
                    b: (chunks) => ({kind: "bold", text: text_of(chunks)}),
                    "z-link": help_link("/help/mute-a-topic"),
                },
            ),
        ),
    };
}

// A title with a link in it looks like no other title, so the link
// becomes a step.
function plain_title(parts: BannerPart[]): {title: BannerPart[]; learn_more: EmptyNarrowStep[]} {
    const title: BannerPart[] = [];
    const learn_more: EmptyNarrowStep[] = [];
    for (const part of parts) {
        if (typeof part === "object" && part.kind === "help_link") {
            title.push(part.text);
            learn_more.push({kind: "learn_more", path: part.path});
        } else {
            title.push(part);
        }
    }
    return {title, learn_more};
}

// With fewer filters there may be results. Most users come to a search
// of all public channels from one of all messages.
function wider_searches(terms: readonly NarrowCanonicalTerm[], state: AppState): EmptyNarrowStep[] {
    const filters = terms.filter(
        (term) => term.operator !== "search" && term.operator !== "channels",
    );
    const last_filter = filters.at(-1);
    if (last_filter === undefined || terms.length === 1) {
        return [];
    }
    const steps: EmptyNarrowStep[] = [
        {
            kind: "remove_term",
            term: last_filter,
            hash: narrow_to_hash(
                {kind: "filter", terms: terms.filter((term) => term !== last_filter)},
                make_narrow_url_context(state),
            ),
        },
    ];
    const [search] = positive_terms(terms, "search");
    if (search !== undefined && filters.length > 1) {
        steps.push({kind: "search_messages", query: search.operand});
    }
    return steps;
}

function no_search_results(
    terms: readonly NarrowCanonicalTerm[],
    ctx: BannerContext,
): PickedBanner {
    const steps = wider_searches(terms, ctx.state);
    return {
        card: {kind: "search", terms},
        title: [$t({defaultMessage: "No search results."})],
        steps: steps.length > 0 ? steps : [{kind: "browse_channels"}],
    };
}

function no_search_results_from_history(): BannerPart[] {
    return $t_parts<BannerPart>(
        {defaultMessage: "No search results from <z-link>your message history</z-link>."},
        {"z-link": help_link("/help/search-for-messages#search-shared-history")},
    );
}

// "No search results", which links to how search treats the history
// of channels when the results may be incomplete.
function no_search_results_title(
    terms: readonly NarrowCanonicalTerm[],
    ctx: BannerContext,
): PickedBanner {
    return ctx.show_search_shared_history
        ? {
              card: {kind: "search", terms},
              title: no_search_results_from_history(),
              steps: wider_searches(terms, ctx.state),
              show_action: true,
          }
        : no_search_results(terms, ctx);
}

// Whether the terms are the search for reactions to the user's own
// messages, which the web app calls Reactions.
function is_reactions_to_own_messages(
    terms: readonly NarrowCanonicalTerm[],
    state: AppState,
): boolean {
    const types = sorted_term_types(terms);
    return (
        types.length === 2 &&
        types[0] === "sender" &&
        types[1] === "has-reaction" &&
        positive_terms(terms, "sender")[0]?.operand === state.current_user_id
    );
}

function why_not_start(message_type: "channel" | "dm"): BannerPart[] {
    return $t_parts<BannerPart>(
        {defaultMessage: "Why not <z-link>start the conversation</z-link>?"},
        {
            "z-link": (chunks) => ({
                kind: "start_conversation",
                message_type,
                text: text_of(chunks),
            }),
        },
    );
}

function default_banner(): PickedBanner {
    return {
        title: [$t({defaultMessage: "There are no messages here."})],
        steps: [{kind: "start_conversation", message_type: "channel"}],
    };
}

// A topic without messages mostly comes from a link to one that was
// moved, renamed or deleted.
function empty_topic_banner(state: AppState): PickedBanner {
    return {
        error_page: "no_messages",
        title: [$t({defaultMessage: "There are no messages here."})],
        ...(!state.is_spectator && {description: why_not_start("channel")}),
    };
}

// A channel without messages, as a new one has none, may still lack
// its people and its description.
function empty_channel_banner(channel: ChannelInfo, state: AppState): PickedBanner {
    const banner: PickedBanner = {
        card: {kind: "channel", channel_id: channel.stream_id},
        title: [$t({defaultMessage: "There are no messages here."})],
    };
    if (state.is_spectator) {
        return banner;
    }
    const steps: EmptyNarrowStep[] = [];
    if (!channel.is_archived && can_subscribe_others(state, channel)) {
        steps.push({kind: "add_subscribers", channel_id: channel.stream_id});
    }
    if (
        channel.description === "" &&
        can_change_permissions_requiring_metadata_access(state, channel)
    ) {
        steps.push({kind: "describe_channel", channel_id: channel.stream_id});
    }
    return {...banner, description: why_not_start("channel"), steps};
}

function channel_missing_banner(state: AppState): PickedBanner {
    if (state.is_spectator) {
        return {
            error_page: "not_allowed",
            title: $t_parts(
                {
                    defaultMessage:
                        "This is not a <z-link>publicly accessible</z-link> conversation.",
                },
                {"z-link": help_link("/help/public-access-option")},
            ),
        };
    }
    return {
        error_page: "not_found",
        title: [
            $t({defaultMessage: "This channel doesn't exist, or you are not allowed to view it."}),
        ],
        steps: [{kind: "browse_channels"}, {kind: "recent_conversations"}],
    };
}

// For a private channel that the user knows of but may not read, as an
// organization administrator may.
function private_channel_banner(
    channel: ChannelInfo | undefined,
    state: AppState,
): PickedBanner | undefined {
    if (
        channel?.invite_only !== true ||
        is_subscribed(state, channel.stream_id) ||
        can_toggle_subscription(state, channel)
    ) {
        return undefined;
    }
    return {
        error_page: "not_allowed",
        title: [
            $t({
                defaultMessage: "You are not allowed to view messages in this private channel.",
            }),
        ],
    };
}

// An empty search, which names the common words the server left out
// of it.
function empty_search_query_banner(
    terms: readonly NarrowCanonicalTerm[],
    ctx: BannerContext,
): PickedBanner {
    const banner = no_search_results_title(terms, ctx);
    const query = positive_terms(terms, "search")[0]?.operand ?? "";
    const search_words = query.split(" ").map((word) => ({
        word,
        is_stop_word: ctx.state.realm.stop_words.includes(word.toLowerCase()),
    }));
    return search_words.some((word) => word.is_stop_word) ? {...banner, search_words} : banner;
}

function positive_terms<T extends NarrowCanonicalTerm["operator"]>(
    terms: readonly NarrowCanonicalTerm[],
    operator: T,
): (NarrowCanonicalTerm & {operator: T})[] {
    return terms.filter(
        (term): term is NarrowCanonicalTerm & {operator: T} =>
            !term.negated && term.operator === operator,
    );
}

function multi_term_banner(
    terms: readonly NarrowCanonicalTerm[],
    ctx: BannerContext,
): PickedBanner {
    const {state} = ctx;
    const channels = positive_terms(terms, "channel");
    if (channels.length > 1) {
        return {
            ...no_search_results(terms, ctx),
            description: $t_parts<BannerPart>(
                {
                    defaultMessage:
                        "<p>You are searching for messages that belong to more than one channel, which is not possible.</p>",
                },
                {p: paragraph},
            ),
        };
    }
    if (positive_terms(terms, "topic").length > 1) {
        return {
            ...no_search_results(terms, ctx),
            description: $t_parts<BannerPart>(
                {
                    defaultMessage:
                        "<p>You are searching for messages that belong to more than one topic, which is not possible.</p>",
                },
                {p: paragraph},
            ),
        };
    }
    if (positive_terms(terms, "sender").length > 1) {
        return {
            ...no_search_results(terms, ctx),
            description: $t_parts<BannerPart>(
                {
                    defaultMessage:
                        "<p>You are searching for messages that are sent by more than one person, which is not possible.</p>",
                },
                {p: paragraph},
            ),
        };
    }
    if (positive_terms(terms, "search").length > 0) {
        return empty_search_query_banner(terms, ctx);
    }
    const [channel] = channels;
    if (channels.length === 1 && channel !== undefined) {
        const channel_info = find_channel(state, channel.operand);
        if (channel_info === undefined) {
            return channel_missing_banner(state);
        }
        if (terms.length === 2 && positive_terms(terms, "topic").length === 1) {
            return private_channel_banner(channel_info, state) ?? empty_topic_banner(state);
        }
    }
    if (is_reactions_to_own_messages(terms, state)) {
        return {
            title: [$t({defaultMessage: "None of your messages have emoji reactions yet."})],
            steps: [{kind: "learn_more", path: "/help/emoji-reactions"}],
        };
    }
    return no_search_results_title(terms, ctx);
}

// Why the user may not send direct messages to user_ids, if they may
// not, as they do not exist or as the web app's
// dm_permission_error_banner.
function dm_error_banner(user_ids: readonly number[], state: AppState): PickedBanner | undefined {
    const missing_count = user_ids.filter((user_id) => state.users[user_id] === undefined).length;
    if (missing_count === 1 && user_ids.length === 1) {
        return {
            error_page: "not_found",
            title: [$t({defaultMessage: "This user does not exist!"})],
            steps: [{kind: "recent_conversations"}],
        };
    }
    if (missing_count > 0) {
        return {
            error_page: "not_found",
            title: [$t({defaultMessage: "One or more of these users do not exist!"})],
            steps: [{kind: "recent_conversations"}],
        };
    }
    const error = check_dm_permissions_and_get_error_string(user_ids, state);
    if (error === undefined) {
        return undefined;
    }
    return {
        title: [error],
        steps: [{kind: "learn_more", path: "/help/restrict-direct-messages"}],
    };
}

// Whom the conversation is with, and why it has no messages.
function dm_banner(user_ids: readonly number[], state: AppState): PickedBanner {
    const error_banner = dm_error_banner(user_ids, state);
    if (error_banner?.error_page !== undefined) {
        return error_banner;
    }
    return {
        card: {kind: "people", user_ids},
        ...(error_banner ?? empty_dm_banner(user_ids, state)),
    };
}

function empty_dm_banner(user_ids: readonly number[], state: AppState): PickedBanner {
    const users = user_ids.map((user_id) => state.users[user_id]);
    const [user] = users;
    if (users.length === 1 && user !== undefined) {
        if (user.user_id === state.current_user_id) {
            return {
                title: [$t({defaultMessage: "You haven't sent yourself any notes yet!"})],
                description: [
                    $t({
                        defaultMessage:
                            "Use this space for personal notes, or to test out Zulip features.",
                    }),
                ],
            };
        }
        if (!user.is_active) {
            return {
                title: [
                    $t(
                        {defaultMessage: "You have no direct messages with {person}."},
                        {person: user.full_name},
                    ),
                ],
            };
        }
        return {
            title: [
                $t(
                    {defaultMessage: "You have no direct messages with {person} yet."},
                    {person: user.full_name},
                ),
            ],
            description: why_not_start("dm"),
        };
    }
    if (users.some((other) => other?.is_active === false)) {
        return {title: [$t({defaultMessage: "You have no direct messages with these users."})]};
    }
    return {
        title: [$t({defaultMessage: "You have no direct messages with these users yet."})],
        description: why_not_start("dm"),
    };
}

function single_term_banner(term: NarrowCanonicalTerm, ctx: BannerContext): PickedBanner {
    const {state} = ctx;
    // The web app reads a negated term as the term itself; a view of
    // what a term leaves out gets no text of its own here.
    if (term.negated) {
        return no_search_results_title([term], ctx);
    }
    switch (term.operator) {
        case "is":
            switch (term.operand) {
                case "starred":
                    return starred_banner();
                case "mentioned":
                    return mentions_banner();
                case "dm":
                    return {
                        title: [$t({defaultMessage: "You have no direct messages yet!"})],
                        steps: [{kind: "start_conversation", message_type: "dm"}],
                    };
                case "unread":
                    return {
                        title: [$t({defaultMessage: "You have no unread messages!"})],
                        steps: [{kind: "recent_conversations"}],
                    };
                case "resolved":
                    return {
                        title: $t_parts<BannerPart>(
                            {
                                defaultMessage:
                                    "No topics in <z-link>your history</z-link> are marked as resolved.",
                            },
                            {
                                "z-link": help_link(
                                    "/help/search-for-messages#search-shared-history",
                                ),
                            },
                        ),
                        show_action: ctx.show_search_shared_history,
                    };
                case "followed":
                    return {
                        title: [$t({defaultMessage: "You aren't following any topics."})],
                        steps: [
                            {kind: "recent_conversations"},
                            {kind: "learn_more", path: "/help/follow-a-topic"},
                        ],
                    };
                case "muted":
                    return {
                        title: [
                            $t({
                                defaultMessage:
                                    "You have no messages in muted topics and channels.",
                            }),
                        ],
                    };
                case "alerted":
                    return {
                        card: {kind: "search", terms: [term]},
                        title: no_search_results_from_history(),
                        show_action: ctx.show_search_shared_history,
                    };
            }
            break;
        case "channel": {
            // Archived channels too, as the web app's stream_data
            // has them.
            const channel = find_channel(state, term.operand);
            if (!is_subscribed(state, term.operand)) {
                if (channel !== undefined && can_toggle_subscription(state, channel)) {
                    return empty_channel_banner(channel, state);
                }
                return private_channel_banner(channel, state) ?? channel_missing_banner(state);
            }
            if (ctx.has_hidden_messages) {
                return muted_topics_banner();
            }
            return channel === undefined ? default_banner() : empty_channel_banner(channel, state);
        }
        case "channels":
            return {title: [$t({defaultMessage: "There are no messages here."})]};
        case "search":
            return empty_search_query_banner([term], ctx);
        case "has":
            return no_search_results_title([term], ctx);
        case "mentions": {
            const user = state.users[term.operand];
            if (user === undefined) {
                return {
                    error_page: "not_found",
                    title: [$t({defaultMessage: "This user does not exist!"})],
                    steps: [{kind: "recent_conversations"}],
                };
            }
            return {
                title: $t_parts<BannerPart>(
                    {
                        defaultMessage:
                            "No messages in <z-link>your message history</z-link> mention {person} yet.",
                    },
                    {
                        "z-link": help_link("/help/search-for-messages#search-shared-history"),
                        person: user.full_name,
                    },
                ),
                show_action: ctx.show_search_shared_history,
            };
        }
        case "dm":
            return dm_banner(term.operand, state);
        case "sender": {
            const sender = state.users[term.operand];
            if (sender === undefined) {
                return {
                    error_page: "not_found",
                    title: [
                        $t({
                            defaultMessage:
                                "This user doesn't exist, or you are not allowed to view any of their messages.",
                        }),
                    ],
                    steps: [{kind: "recent_conversations"}],
                };
            }
            return {
                title: [
                    $t(
                        {defaultMessage: "You haven't received any messages sent by {person} yet."},
                        {person: sender.full_name},
                    ),
                ],
                show_action: ctx.show_search_shared_history,
            };
        }
        case "dm-including": {
            // Other conversations with these users may have messages.
            const error_banner = dm_error_banner(term.operand, state);
            if (error_banner !== undefined) {
                return error_banner;
            }
            const people = term.operand.flatMap((user_id) => state.users[user_id] ?? []);
            if (people.length === 1 && people[0]?.user_id === state.current_user_id) {
                return {
                    title: [
                        $t({
                            defaultMessage: "You don't have any direct message conversations yet.",
                        }),
                    ],
                };
            }
            return {
                title: [
                    $t(
                        {defaultMessage: "You have no direct messages including {people} yet."},
                        {people: people.map((user) => user.full_name).join(", ")},
                    ),
                ],
            };
        }
    }
    return default_banner();
}

// Whether the narrow is the combined feed, as the web app's
// Filter.is_in_home.
function is_in_home(narrow: Narrow): boolean {
    const [only_term, second_term] = narrow.kind === "filter" ? narrow.terms : [];
    // "-is:muted" is the new name of "in:home".
    return (
        narrow.kind === "combined_feed" ||
        (only_term !== undefined &&
            second_term === undefined &&
            ((only_term.operator === "in" && only_term.operand === "home" && !only_term.negated) ||
                (only_term.operator === "is" &&
                    only_term.operand === "muted" &&
                    only_term.negated)))
    );
}

export const public_channels_hash = "#narrow/channels/public";

// The same search in all public channels, as the web app's
// hash_util.search_public_streams_notice_url.
function public_search_hash(terms: readonly NarrowCanonicalTerm[], state: AppState): string {
    const public_channels: NarrowCanonicalTerm = {
        operator: "channels",
        operand: "public",
        negated: false,
    };
    return narrow_to_hash(
        {kind: "filter", terms: [public_channels, ...terms]},
        make_narrow_url_context(state),
    );
}

export function empty_narrow_banner(narrow: Narrow, state: AppState): EmptyNarrowBanner {
    if (is_in_home(narrow)) {
        return {
            title: [$t({defaultMessage: "There are no messages in your combined feed."})],
            steps: state.is_spectator
                ? []
                : [{kind: "view_public_channels"}, {kind: "browse_channels"}],
        };
    }
    const terms = narrow_to_terms(narrow, state.current_user_id);
    const [first] = terms;
    if (first === undefined) {
        return {steps: [], ...default_banner()};
    }
    const ctx: BannerContext = {
        state,
        show_search_shared_history: may_have_incomplete_message_history(terms, state),
        // The feed leaves out the messages of muted topics, so it may
        // look empty with messages.
        has_hidden_messages: (state.narrows[narrow_key(narrow)]?.message_ids.length ?? 0) > 0,
    };
    const {
        show_action,
        steps: own_steps = [],
        title: title_parts,
        ...banner
    } = terms.length === 1 ? single_term_banner(first, ctx) : multi_term_banner(terms, ctx);
    const {title, learn_more} = plain_title(title_parts);
    const steps = [...own_steps, ...learn_more];
    return {
        ...banner,
        title,
        steps:
            show_action === true
                ? [
                      {kind: "search_public_channels", hash: public_search_hash(terms, state)},
                      ...steps,
                  ]
                : steps,
    };
}

// Whether the narrow's results may leave out messages the user could
// read, as the web app's Filter.may_have_incomplete_message_history:
// the server searches only the channel history the user received,
// unless the narrow is of channels, direct messages, or the user's
// own flags.
function may_have_incomplete_message_history(
    terms: readonly NarrowCanonicalTerm[],
    state: AppState,
): boolean {
    // As Filter.has_operator, which counts negated search and has
    // terms.
    const has_operator = (operator: NarrowCanonicalTerm["operator"]): boolean =>
        terms.some(
            (term) =>
                term.operator === operator &&
                (!term.negated || term.operator === "search" || term.operator === "has"),
        );
    const is_terms = positive_terms(terms, "is");
    return !(
        is_terms[0]?.operand === "dm" ||
        has_operator("dm") ||
        has_operator("dm-including") ||
        has_operator("channel") ||
        has_operator("channels") ||
        (is_terms.length > 0 && is_terms.every((term) => term.operand !== "resolved")) ||
        is_reactions_to_own_messages(terms, state)
    );
}

// What the oldest message of a narrow follows, as the web app's
// message_feed_top_notices.ts: the results leave out the history of
// public channels from when the user was not subscribed.
export type EndOfResults = {
    kind: "combined_feed" | "search";
    // The same search with that history.
    expand_hash: string;
};

export function end_of_results(narrow: Narrow, state: AppState): EndOfResults | undefined {
    if (state.is_spectator) {
        // They see the whole history of what they may see.
        return undefined;
    }
    if (is_in_home(narrow)) {
        return {kind: "combined_feed", expand_hash: public_channels_hash};
    }
    const terms = narrow_to_terms(narrow, state.current_user_id);
    return may_have_incomplete_message_history(terms, state)
        ? {kind: "search", expand_hash: public_search_hash(terms, state)}
        : undefined;
}
