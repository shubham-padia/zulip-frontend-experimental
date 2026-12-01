// The navbar title and the browser tab title of Inbox, Recent
// conversations and Drafts, as the web app's message_view_header
// for them.

import type {JSX} from "@solidjs/web";
import {Match, Switch} from "solid-js";

import {$t} from "../i18n.ts";
import {ClockIcon, FileTextIcon, InboxIcon} from "../icons.tsx";
import {combined_feed_unread_count, get_unread_counts} from "../left_sidebar/unread_counts.ts";
import type {AppState} from "../state/types.ts";

export type ViewKind = "inbox" | "recent" | "drafts";

export function view_name(view: ViewKind): string {
    switch (view) {
        case "inbox":
            return $t({defaultMessage: "Inbox"});
        case "recent":
            return $t({defaultMessage: "Recent conversations"});
        default:
            return $t({defaultMessage: "Drafts"});
    }
}

function view_description(view: ViewKind): string {
    switch (view) {
        case "inbox":
            return $t({defaultMessage: "Overview of your conversations with unread messages."});
        case "recent":
            return $t({defaultMessage: "Overview of ongoing conversations."});
        default:
            return $t({defaultMessage: "Messages you started but have not sent yet."});
    }
}

// The browser tab's title, as narrow_document_title's, such as
// "(3) Inbox - Zulip Dev - Zulip".
export function view_document_title(view: ViewKind, state: AppState): string {
    const unread_count = combined_feed_unread_count(get_unread_counts(state), state);
    const prefix = unread_count > 0 ? `(${unread_count}) ` : "";
    return `${prefix}${view_name(view)} - ${state.realm.realm_name} - Zulip`;
}

// Uses the narrow title's classes, so that it looks the same.
export function ViewTitle(props: {view: ViewKind}): JSX.Element {
    return (
        <div class="narrow-title">
            <span class="narrow-title-icon">
                <Switch>
                    <Match when={props.view === "inbox"}>
                        <InboxIcon class="app-icon" />
                    </Match>
                    <Match when={props.view === "recent"}>
                        <ClockIcon class="app-icon" />
                    </Match>
                    <Match when={props.view === "drafts"}>
                        <FileTextIcon class="app-icon" />
                    </Match>
                </Switch>
            </span>
            <h1 class="narrow-title-name">{view_name(props.view)}</h1>
            <p class="narrow-title-description">{view_description(props.view)}</p>
        </div>
    );
}
