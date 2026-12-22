// What an empty narrow says, as zulip/zulip's pick_empty_narrow_banner
// in web/src/narrow_banner.ts (Apache-2.0).

import {can_toggle_subscription} from "../channels/channel_permissions.ts";
import {dm_permission_error} from "../compose/compose_validate.ts";
import {$t, $t_parts} from "../i18n.ts";
import type {NarrowCanonicalTerm} from "../narrow_terms.ts";
import {sorted_term_types} from "../narrow_terms.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_to_hash, narrow_to_terms} from "../narrow_url.ts";
import {find_channel, is_subscribed_to} from "../state/channel_info.ts";
import {narrow_key} from "../state/narrow_key.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState} from "../state/types.ts";
import {is_user_in_setting_group} from "../state/user_groups.ts";

// A piece of a banner's text: plain text, or what Zulip's message
// marks up with a tag.
export type BannerPart =
    | string
    // A page that the server serves, such as of the help center.
    | {kind: "help_link"; path: string; text: string}
    // Another narrow of the app.
    | {kind: "narrow_link"; hash: string; text: string}
    // Opens the compose box to the narrow's conversation.
    | {kind: "compose_link"; message_type: "channel" | "dm"; text: string}
    | {kind: "bold"; text: string}
    | {kind: "star_icon"};

export type EmptyNarrowBanner = {
    title: BannerPart[];
    description?: BannerPart[];
    // The icon above the text: the view's own, or a speech bubble.
    icon?: "starred" | "mentioned";
    // The same search in all public channels, for a narrow whose
    // results may leave out the history of channels the user joined
    // late or never joined.
    public_search_hash?: string;
    // The words of a search the server partly ignored, marking the
    // stop words it left out.
    search_words?: {word: string; is_stop_word: boolean}[];
};

// A banner as the web app picks it, before the narrow's search in all
// public channels is added when it shows the action.
type PickedBanner = Omit<EmptyNarrowBanner, "public_search_hash"> & {show_action?: boolean};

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

function compose_link(message_type: "channel" | "dm"): (chunks: Chunks) => BannerPart {
    return (chunks) => ({kind: "compose_link", message_type, text: text_of(chunks)});
}

function start_conversation(message_type: "channel" | "dm"): BannerPart[] {
    return $t_parts<BannerPart>(
        {defaultMessage: "Why not <z-link>start the conversation</z-link>?"},
        {"z-link": compose_link(message_type)},
    );
}

// A paragraph tag, which the feed's own paragraph replaces.
function paragraph(chunks: Chunks): BannerPart {
    return text_of(chunks);
}

function starred_banner(): PickedBanner {
    return {
        title: [$t({defaultMessage: "You have no starred messages."})],
        description: $t_parts<BannerPart>(
            {
                defaultMessage:
                    "Starring messages is a good way to keep track of important messages, such as tasks you need to go back to, or useful references. To star a message, hover over a message and click the <star-icon></star-icon>. <z-link>Learn more</z-link>",
            },
            {
                "star-icon": () => ({kind: "star_icon"}),
                "z-link": help_link("/help/star-a-message"),
            },
        ),
        icon: "starred",
    };
}

function mentions_banner(): PickedBanner {
    return {
        title: [$t({defaultMessage: "This view will show messages where you are mentioned."})],
        description: $t_parts<BannerPart>(
            {
                defaultMessage:
                    "To call attention to a message, you can mention a user, a group, topic participants, or all subscribers to a channel. Type @ in the compose box, and choose who you'd like to mention from the list of suggestions. <z-link>Learn more</z-link>",
            },
            {"z-link": help_link("/help/mention-a-user-or-group")},
        ),
        icon: "mentioned",
    };
}

function muted_topics_banner(): PickedBanner {
    return {
        title: [$t({defaultMessage: "You have muted all the topics in this channel."})],
        description: $t_parts<BannerPart>(
            {
                defaultMessage:
                    "To view a muted topic, click <b>show all topics</b> in the left sidebar, and select one from the list. <z-link>Learn more</z-link>",
            },
            {
                b: (chunks) => ({kind: "bold", text: text_of(chunks)}),
                "z-link": help_link("/help/mute-a-topic"),
            },
        ),
    };
}

function no_search_results(): PickedBanner {
    return {title: [$t({defaultMessage: "No search results."})]};
}

function no_search_results_from_history(): BannerPart[] {
    return $t_parts<BannerPart>(
        {defaultMessage: "No search results from <z-link>your message history</z-link>."},
        {"z-link": help_link("/help/search-for-messages#search-shared-history")},
    );
}

// "No search results", which links to how search treats the history
// of channels when the results may be incomplete.
function no_search_results_title(ctx: BannerContext): PickedBanner {
    return ctx.show_search_shared_history
        ? {title: no_search_results_from_history(), show_action: true}
        : no_search_results();
}

function default_banner(state: AppState): PickedBanner {
    return {
        title: [$t({defaultMessage: "There are no messages here."})],
        ...(!state.is_spectator && {description: start_conversation("channel")}),
    };
}

function channel_missing_banner(): PickedBanner {
    return {
        title: [
            $t({defaultMessage: "This channel doesn't exist, or you are not allowed to view it."}),
        ],
    };
}

// An empty search, which names the common words the server left
// out of it, as the web app's empty_search_query_banner.
function empty_search_banner(
    terms: readonly NarrowCanonicalTerm[],
    ctx: BannerContext,
): PickedBanner {
    const banner = no_search_results_title(ctx);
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
            ...no_search_results(),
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
            ...no_search_results(),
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
            ...no_search_results(),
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
        return empty_search_banner(terms, ctx);
    }
    const [channel] = channels;
    if (channels.length === 1 && channel !== undefined) {
        if (find_channel(state, channel.operand) === undefined) {
            return channel_missing_banner();
        }
        if (terms.length === 2 && positive_terms(terms, "topic").length === 1) {
            return default_banner(ctx.state);
        }
    }
    const types = sorted_term_types(terms);
    if (
        types.length === 2 &&
        types[0] === "sender" &&
        types[1] === "has-reaction" &&
        positive_terms(terms, "sender")[0]?.operand === state.current_user_id
    ) {
        return {
            title: [$t({defaultMessage: "None of your messages have emoji reactions yet."})],
            description: $t_parts<BannerPart>(
                {defaultMessage: "Learn more about emoji reactions <z-link>here</z-link>."},
                {"z-link": help_link("/help/emoji-reactions")},
            ),
        };
    }
    return no_search_results_title(ctx);
}

// Why the user may not send direct messages to user_ids, if they may
// not, as the web app's dm_permission_error_banner. A conversation
// known to be empty also needs the user to be allowed to start it.
function dm_permission_error_banner(
    user_ids: readonly number[],
    state: AppState,
    is_known_empty_conversation: boolean,
): PickedBanner | undefined {
    let error = dm_permission_error(user_ids, state);
    if (
        error === undefined &&
        is_known_empty_conversation &&
        !is_user_in_setting_group(
            state.realm.realm_direct_message_initiator_group,
            state.current_user_id,
            state,
        ) &&
        user_ids.some(
            (user_id) => user_id !== state.current_user_id && state.users[user_id]?.is_bot !== true,
        )
    ) {
        error = $t({defaultMessage: "You are not allowed to start direct message conversations."});
    }
    if (error === undefined) {
        return undefined;
    }
    return {
        title: [error],
        description: $t_parts<BannerPart>(
            {defaultMessage: "<z-link>Learn more.</z-link>"},
            {"z-link": help_link("/help/restrict-direct-messages")},
        ),
    };
}

function dm_banner(user_ids: readonly number[], state: AppState): PickedBanner {
    const users = user_ids.map((user_id) => state.users[user_id]);
    if (users.length === 1 && users[0] === undefined) {
        return {title: [$t({defaultMessage: "This user does not exist!"})]};
    }
    if (users.includes(undefined)) {
        return {title: [$t({defaultMessage: "One or more of these users do not exist!"})]};
    }
    // The narrow's messages are all fetched, so the conversation is
    // known to be empty.
    const permission_error = dm_permission_error_banner(user_ids, state, true);
    if (permission_error !== undefined) {
        return permission_error;
    }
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
            description: start_conversation("dm"),
        };
    }
    if (users.some((other) => other?.is_active === false)) {
        return {title: [$t({defaultMessage: "You have no direct messages with these users."})]};
    }
    return {
        title: [$t({defaultMessage: "You have no direct messages with these users yet."})],
        description: start_conversation("dm"),
    };
}

function single_term_banner(term: NarrowCanonicalTerm, ctx: BannerContext): PickedBanner {
    const {state} = ctx;
    // The web app reads a negated term as the term itself; a view of
    // what a term leaves out gets no text of its own here.
    if (term.negated) {
        return no_search_results_title(ctx);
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
                        description: start_conversation("dm"),
                    };
                case "unread":
                    return {title: [$t({defaultMessage: "You have no unread messages!"})]};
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
                    return {title: [$t({defaultMessage: "You aren't following any topics."})]};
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
                        title: no_search_results_from_history(),
                        show_action: ctx.show_search_shared_history,
                    };
            }
            break;
        case "channel": {
            // Archived channels too, as the web app's stream_data
            // has them.
            if (!is_subscribed_to(state, term.operand)) {
                const channel = find_channel(state, term.operand);
                if (channel !== undefined) {
                    if (can_toggle_subscription(state, channel)) {
                        return default_banner(ctx.state);
                    }
                    if (channel.invite_only) {
                        return {
                            title: [
                                $t({
                                    defaultMessage:
                                        "You are not allowed to view messages in this private channel.",
                                }),
                            ],
                        };
                    }
                }
                return channel_missing_banner();
            }
            if (ctx.has_hidden_messages) {
                return muted_topics_banner();
            }
            break;
        }
        case "channels":
            return {title: [$t({defaultMessage: "There are no messages here."})]};
        case "search":
            return empty_search_banner([term], ctx);
        case "has":
            return {
                title: no_search_results_from_history(),
                show_action: ctx.show_search_shared_history,
            };
        case "mentions": {
            const user = state.users[term.operand];
            if (user === undefined) {
                return {title: [$t({defaultMessage: "This user does not exist!"})]};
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
                    title: [
                        $t({
                            defaultMessage:
                                "This user doesn't exist, or you are not allowed to view any of their messages.",
                        }),
                    ],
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
            const users = term.operand.map((user_id) => state.users[user_id]);
            if (users.length === 1 && users[0] === undefined) {
                return {title: [$t({defaultMessage: "This user does not exist!"})]};
            }
            const people = users.filter((user) => user !== undefined);
            if (people.length < users.length) {
                return {title: [$t({defaultMessage: "One or more of these users do not exist!"})]};
            }
            // Other conversations with these users may have messages.
            const permission_error = dm_permission_error_banner(term.operand, state, false);
            if (permission_error !== undefined) {
                return permission_error;
            }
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
    return default_banner(ctx.state);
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
        const title = [$t({defaultMessage: "There are no messages in your combined feed."})];
        if (state.is_spectator) {
            return {title};
        }
        return {
            title,
            description: $t_parts<BannerPart>(
                {
                    defaultMessage:
                        "Would you like to <z-link>view messages in all public channels</z-link>?",
                },
                {
                    "z-link": (chunks) => ({
                        kind: "narrow_link",
                        hash: public_channels_hash,
                        text: text_of(chunks),
                    }),
                },
            ),
        };
    }
    const terms = narrow_to_terms(narrow, state.current_user_id);
    const [first] = terms;
    if (first === undefined) {
        return default_banner(state);
    }
    const ctx: BannerContext = {
        state,
        show_search_shared_history: may_have_incomplete_message_history(terms, state),
        // The feed leaves out the messages of muted topics, so it may
        // look empty with messages.
        has_hidden_messages: (state.narrows[narrow_key(narrow)]?.message_ids.length ?? 0) > 0,
    };
    const {show_action, ...banner} =
        terms.length === 1 ? single_term_banner(first, ctx) : multi_term_banner(terms, ctx);
    if (show_action !== true) {
        return banner;
    }
    return {...banner, public_search_hash: public_search_hash(terms, state)};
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
    const types = sorted_term_types(terms);
    return !(
        is_terms[0]?.operand === "dm" ||
        has_operator("dm") ||
        has_operator("dm-including") ||
        has_operator("channel") ||
        has_operator("channels") ||
        (is_terms.length > 0 && is_terms.every((term) => term.operand !== "resolved")) ||
        (types.length === 2 &&
            types[0] === "sender" &&
            types[1] === "has-reaction" &&
            positive_terms(terms, "sender")[0]?.operand === state.current_user_id)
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
