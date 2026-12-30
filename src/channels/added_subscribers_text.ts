// What subscribing others to a channel did, in words, as zulip/zulip's
// stream_subscription_request_result.hbs (Apache-2.0).

import {$t, intl} from "../i18n.ts";
import type {AppState} from "../state/types.ts";

export type AddedSubscribers = {
    subscribed: number[];
    already_subscribed: number[];
    // The deactivated users of a group or channel.
    ignored: number[];
};

// The users are named only when they are few.
export function added_subscribers_text(
    {subscribed, already_subscribed, ignored}: AddedSubscribers,
    state: Pick<AppState, "users">,
): string[] {
    const names = (user_ids: number[]): string =>
        intl.formatList(
            user_ids.map(
                (user_id) =>
                    state.users[user_id]?.full_name ?? $t({defaultMessage: "Unknown user"}),
            ),
        );
    if (subscribed.length + ignored.length === 0) {
        return [$t({defaultMessage: "All users were already subscribed."})];
    }
    const by_name = subscribed.length + already_subscribed.length + ignored.length <= 5;
    const lines: string[] = [];
    if (subscribed.length > 0) {
        lines.push(
            by_name
                ? $t({defaultMessage: "Subscribed: {names}."}, {names: names(subscribed)})
                : $t(
                      {
                          defaultMessage:
                              "Subscribed: {count, plural, one {# user.} other {# users.}}",
                      },
                      {count: subscribed.length},
                  ),
        );
    }
    if (already_subscribed.length > 0) {
        lines.push(
            by_name
                ? $t(
                      {defaultMessage: "Already subscribed: {names}."},
                      {names: names(already_subscribed)},
                  )
                : $t(
                      {
                          defaultMessage:
                              "Already subscribed: {count, plural, one {# user.} other {# users.}}",
                      },
                      {count: already_subscribed.length},
                  ),
        );
    }
    if (ignored.length > 0) {
        lines.push(
            by_name
                ? $t(
                      {defaultMessage: "Ignored deactivated users: {names}."},
                      {names: names(ignored)},
                  )
                : $t(
                      {
                          defaultMessage:
                              "Ignored deactivated: {count, plural, one {# user.} other {# users.}}",
                      },
                      {count: ignored.length},
                  ),
        );
    }
    return lines;
}
