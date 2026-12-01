// Titles and empty-view texts for filter narrows, such as
// "is:starred" or a search, as zulip/zulip's Filter.get_title in
// web/src/filter.ts and web/src/narrow_banner.ts (Apache-2.0).

import {$t} from "../i18n.ts";
import type {NarrowCanonicalTerm} from "../narrow_terms.ts";
import {sorted_term_types} from "../narrow_terms.ts";
import type {AppState} from "../state/types.ts";

type TitleState = Pick<AppState, "users" | "current_user_id">;

function only_sender(terms: readonly NarrowCanonicalTerm[]): number | undefined {
    const [term] = terms;
    return terms.length === 1 && term?.operator === "sender" && !term.negated
        ? term.operand
        : undefined;
}

// A title for the narrows the web app names, such as "Starred
// messages"; undefined for a search, which the search bar describes.
export function filter_title(
    terms: readonly NarrowCanonicalTerm[],
    state: TitleState,
): string | undefined {
    const sender_id = only_sender(terms);
    if (sender_id !== undefined) {
        const sender = state.users[sender_id];
        if (sender === undefined) {
            return $t({defaultMessage: "Messages sent by unknown user"});
        }
        if (sender_id === state.current_user_id) {
            return $t({defaultMessage: "Messages sent by you"});
        }
        return $t({defaultMessage: "Messages sent by {sender}"}, {sender: sender.full_name});
    }
    const types = sorted_term_types(terms);
    if (types.length === 2 && types[0] === "sender" && types[1] === "has-reaction") {
        const sender = terms.find((term) => term.operator === "sender");
        if (sender?.operand === state.current_user_id) {
            return $t({defaultMessage: "Reactions"});
        }
    }
    if (types.length !== 1) {
        return undefined;
    }
    switch (types[0]) {
        case "in-all":
            return $t({defaultMessage: "All messages including muted channels"});
        case "channels-public":
            return $t({defaultMessage: "Messages in all public channels"});
        case "channels-archived":
            return $t({defaultMessage: "Messages in your archived channels"});
        case "not-channels-archived":
            return $t({defaultMessage: "Messages not in archived channels"});
        case "channels-web-public":
            return $t({defaultMessage: "Messages in all web-public channels"});
        case "is-starred":
            return $t({defaultMessage: "Starred messages"});
        case "is-mentioned":
            return $t({defaultMessage: "Mentions"});
        case "is-dm":
            return $t({defaultMessage: "Direct message feed"});
        case "not-is-dm":
            return $t({defaultMessage: "Channel messages"});
        case "is-resolved":
            return $t({defaultMessage: "Resolved topics"});
        case "is-followed":
            return $t({defaultMessage: "Followed topics"});
        case "is-alerted":
            return $t({defaultMessage: "Alerted messages"});
        case "is-unread":
            return $t({defaultMessage: "Unread messages"});
    }
    return undefined;
}

// Whether the narrow is a search, which the search bar keeps showing,
// rather than a view with a title, as the web app's
// Filter.is_common_narrow.
export function is_search_narrow(
    terms: readonly NarrowCanonicalTerm[],
    state: TitleState,
): boolean {
    return filter_title(terms, state) === undefined;
}

// The free text of a search, if any.
export function search_query(terms: readonly NarrowCanonicalTerm[]): string | undefined {
    const words = terms
        .filter((term) => term.operator === "search" && !term.negated)
        .map((term) => String(term.operand));
    return words.length > 0 ? words.join(" ") : undefined;
}

export type FilterBanner = {title: string; description?: string};

// What an empty filter narrow says, as narrow_banner.ts.
export function empty_filter_banner(
    terms: readonly NarrowCanonicalTerm[],
    state: TitleState,
): FilterBanner {
    const no_results = $t({defaultMessage: "No search results."});
    const positive = terms.filter((term) => !term.negated);
    if (terms.length > 1) {
        if (positive.filter((term) => term.operator === "topic").length > 1) {
            return {
                title: no_results,
                description: $t({
                    defaultMessage:
                        "You are searching for messages that belong to more than one topic, which is not possible.",
                }),
            };
        }
        if (positive.filter((term) => term.operator === "sender").length > 1) {
            return {
                title: no_results,
                description: $t({
                    defaultMessage:
                        "You are searching for messages that are sent by more than one person, which is not possible.",
                }),
            };
        }
        const types = sorted_term_types(terms);
        if (
            types.length === 2 &&
            types[0] === "sender" &&
            types[1] === "has-reaction" &&
            terms.some(
                (term) => term.operator === "sender" && term.operand === state.current_user_id,
            )
        ) {
            return {title: $t({defaultMessage: "None of your messages have emoji reactions yet."})};
        }
        return {title: no_results};
    }
    const [term] = terms;
    if (term === undefined || term.negated) {
        return {title: no_results};
    }
    switch (term.operator) {
        case "is":
            switch (term.operand) {
                case "starred":
                    return {title: $t({defaultMessage: "You have no starred messages."})};
                case "mentioned":
                    return {
                        title: $t({
                            defaultMessage: "This view will show messages where you are mentioned.",
                        }),
                    };
                case "dm":
                    return {title: $t({defaultMessage: "You have no direct messages yet!"})};
                case "unread":
                    return {title: $t({defaultMessage: "You have no unread messages!"})};
                case "resolved":
                    return {
                        title: $t({
                            defaultMessage: "No topics in your history are marked as resolved.",
                        }),
                    };
                case "followed":
                    return {title: $t({defaultMessage: "You aren't following any topics."})};
                case "muted":
                    return {
                        title: $t({
                            defaultMessage: "You have no messages in muted topics and channels.",
                        }),
                    };
            }
            break;
        case "channels":
            return {title: $t({defaultMessage: "There are no messages here."})};
        case "sender": {
            const sender = state.users[term.operand];
            if (sender === undefined) {
                return {
                    title: $t({
                        defaultMessage:
                            "This user doesn't exist, or you are not allowed to view any of their messages.",
                    }),
                };
            }
            return {
                title: $t(
                    {defaultMessage: "You haven't received any messages sent by {person} yet."},
                    {person: sender.full_name},
                ),
            };
        }
        case "dm-including": {
            const users = term.operand.map((user_id) => state.users[user_id]);
            if (users.includes(undefined)) {
                return {
                    title:
                        users.length === 1
                            ? $t({defaultMessage: "This user does not exist!"})
                            : $t({defaultMessage: "One or more of these users do not exist!"}),
                };
            }
            if (term.operand.length === 1 && term.operand[0] === state.current_user_id) {
                return {
                    title: $t({
                        defaultMessage: "You don't have any direct message conversations yet.",
                    }),
                };
            }
            return {
                title: $t(
                    {defaultMessage: "You have no direct messages including {people} yet."},
                    {
                        people: users
                            .filter((user) => user !== undefined)
                            .map((user) => user.full_name)
                            .join(", "),
                    },
                ),
            };
        }
    }
    return {title: no_results};
}
