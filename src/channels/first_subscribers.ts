import type {AppState} from "../state/types.ts";

// Some of the people in a channel, once its subscribers have loaded, up
// to a count: the current user first, as in the list of all.
export function first_subscribers(
    state: Pick<AppState, "channel_subscribers" | "users" | "current_user_id">,
    channel_id: number,
    count: number,
): number[] {
    const subscribed = state.channel_subscribers[channel_id]?.subscribed ?? {};
    const ids = subscribed[state.current_user_id] === true ? [state.current_user_id] : [];
    // Object.entries would read each of up to thousands of subscribers.
    for (const key of Reflect.ownKeys(subscribed)) {
        if (ids.length === count) {
            break;
        }
        const user_id = Number(key);
        if (
            user_id !== state.current_user_id &&
            subscribed[user_id] === true &&
            state.users[user_id]?.is_active === true
        ) {
            ids.push(user_id);
        }
    }
    return ids;
}
