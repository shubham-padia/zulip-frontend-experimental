// The user's home view, as the web app's hashchange.ts goes to it for
// the "#" hash: Inbox, Recent conversations or the combined feed, by
// the web_home_view setting.

import type {AppState, WebHomeView} from "../state/types.ts";

const home_view_hashes: Record<WebHomeView, string> = {
    inbox: "#inbox",
    recent_topics: "#recent",
    all_messages: "#feed",
};

export function home_view_hash(state: Pick<AppState, "user_settings">): string {
    return home_view_hashes[state.user_settings.web_home_view];
}
