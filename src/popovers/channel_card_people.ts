// Who a channel's card says is in the channel.

import {has_metadata_access} from "../channels/channel_permissions.ts";
import {first_subscribers} from "../channels/first_subscribers.ts";
import {subscriber_count_text} from "../channels/subscriber_count.tsx";
import {$t, intl} from "../i18n.ts";
import {is_user_muted} from "../muted_users.ts";
import {mark_guest_name} from "../people.ts";
import {first_names} from "../pills/first_names.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";

const MAX_NAMES = 2;

// Whether the user may know who is in the channel.
export function can_see_channel_people(state: AppState, channel: ChannelInfo): boolean {
    return (
        !state.is_spectator &&
        channel.subscriber_count !== undefined &&
        has_metadata_access(state, channel)
    );
}

// Two of the people in the channel, for their pictures, and a line such
// as "Iago, Zoe and 12 others", or only how many there are where none
// can be named. The user knows that they are in it, so they are named
// only where nobody else is left to name.
export function channel_card_people(
    state: AppState,
    channel: ChannelInfo,
): {user_ids: number[]; text: string} {
    const count = channel.subscriber_count ?? 0;
    const me = state.current_user_id;
    // Someone muted is one of the others.
    const muted_count = Object.keys(state.muted_users).length;
    // While the list loads, it has only who joined since.
    const known =
        state.channel_subscribers[channel.stream_id]?.status === "loading"
            ? []
            : first_subscribers(state, channel.stream_id, MAX_NAMES + 1 + muted_count);
    const user_ids = known
        .filter((user_id) => user_id !== me && !is_user_muted(state, user_id))
        .slice(0, MAX_NAMES);
    if (user_ids.length < MAX_NAMES && known.includes(me)) {
        user_ids.unshift(me);
    }
    if (user_ids.length === 0) {
        return {user_ids, text: subscriber_count_text(count)};
    }
    const other_ids = user_ids.filter((user_id) => user_id !== me);
    const other_names = first_names(
        other_ids.map((user_id) => state.users[user_id]!.full_name),
    ).map((name, index) => mark_guest_name(name, other_ids[index]!, state));
    const names = user_ids.includes(me)
        ? [$t({defaultMessage: "You"}), ...other_names]
        : other_names;
    const others_count = count - names.length;
    return {
        user_ids,
        text:
            others_count <= 0
                ? intl.formatList(names)
                : $t(
                      {
                          defaultMessage:
                              "{names} and {count, plural, one {# other} other {# others}}",
                      },
                      {names: intl.formatList(names, {type: "unit"}), count: others_count},
                  ),
    };
}
