// What an empty narrow says, following zulip/zulip's
// web/src/narrow_banner.ts for the narrows this client supports.

import {$t} from "../i18n.ts";
import type {Narrow} from "../narrow_url.ts";
import {empty_filter_banner} from "../search/filter_narrow_text.ts";
import {get_channel_info} from "../state/channel_info.ts";
import type {AppState} from "../state/types.ts";

export type EmptyNarrowBanner = {
    title: string;
    description?: string;
    // The views whose empty state explains how to fill them, with a
    // link to the help center, as narrow_banner.ts's
    // STARRED_MESSAGES_VIEW_EMPTY_BANNER and MENTIONS_VIEW_EMPTY_BANNER.
    help?: "starred" | "mentioned";
};

export function empty_narrow_banner(narrow: Narrow, state: AppState): EmptyNarrowBanner {
    switch (narrow.kind) {
        case "combined_feed":
            return {title: $t({defaultMessage: "There are no messages in your combined feed."})};
        case "mentions":
            return {
                title: $t({
                    defaultMessage: "This view will show messages where you are mentioned.",
                }),
                help: "mentioned",
            };
        case "starred":
            return {title: $t({defaultMessage: "You have no starred messages."}), help: "starred"};
        case "my_reactions":
            return {title: $t({defaultMessage: "None of your messages have emoji reactions yet."})};
        case "channel":
        case "topic":
            if (get_channel_info(state, narrow.channel_id) === undefined) {
                return {
                    title: $t({
                        defaultMessage:
                            "This channel doesn't exist, or you are not allowed to view it.",
                    }),
                };
            }
            return {title: $t({defaultMessage: "There are no messages here."})};
        case "filter":
            return empty_filter_banner(narrow.terms, state);
    }

    const users = narrow.user_ids.map((user_id) => state.users[user_id]);
    if (users.length === 1 && users[0] === undefined) {
        return {title: $t({defaultMessage: "This user does not exist!"})};
    }
    if (users.includes(undefined)) {
        return {title: $t({defaultMessage: "One or more of these users do not exist!"})};
    }
    const [user] = users;
    if (users.length === 1 && user !== undefined) {
        if (user.user_id === state.current_user_id) {
            return {
                title: $t({defaultMessage: "You haven't sent yourself any notes yet!"}),
                description: $t({
                    defaultMessage:
                        "Use this space for personal notes, or to test out Zulip features.",
                }),
            };
        }
        if (!user.is_active) {
            return {
                title: $t(
                    {defaultMessage: "You have no direct messages with {person}."},
                    {person: user.full_name},
                ),
            };
        }
        return {
            title: $t(
                {defaultMessage: "You have no direct messages with {person} yet."},
                {person: user.full_name},
            ),
        };
    }
    if (users.some((other) => other?.is_active === false)) {
        return {title: $t({defaultMessage: "You have no direct messages with these users."})};
    }
    return {title: $t({defaultMessage: "You have no direct messages with these users yet."})};
}
