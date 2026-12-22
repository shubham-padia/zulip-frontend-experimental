// The user's home view, as the web app's hashchange.ts goes to it for
// the "#" hash: Inbox, Recent conversations or the combined feed, by
// the web_home_view setting.

import {$t} from "../i18n.ts";
import type {AppState, WebHomeView} from "../state/types.ts";

const home_view_hashes: Record<WebHomeView, string> = {
    inbox: "#inbox",
    recent_topics: "#recent",
    all_messages: "#feed",
};

// As in the web app, a URL without a hash opens the home view.
export function hash_or_home_view(hash: string, state: Pick<AppState, "user_settings">): string {
    return hash === "" ? home_view_hash(state) : hash;
}

export function home_view_hash(state: Pick<AppState, "user_settings">): string {
    return home_view_hashes[state.user_settings.web_home_view];
}

export function home_view_label(home_view: WebHomeView): string {
    const labels: Record<WebHomeView, string> = {
        inbox: $t({defaultMessage: "Inbox"}),
        recent_topics: $t({defaultMessage: "Recent conversations"}),
        all_messages: $t({defaultMessage: "Combined feed"}),
    };
    return labels[home_view];
}
