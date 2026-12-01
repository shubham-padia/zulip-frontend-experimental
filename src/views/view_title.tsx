// The navbar title and the browser tab title of Inbox, Recent
// conversations, Drafts and Scheduled messages, as the web app's
// message_view_header for them.

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch} from "solid-js";

import {$t} from "../i18n.ts";
import {CalendarIcon, ClockIcon, FileTextIcon, InboxIcon} from "../icons.tsx";
import {combined_feed_unread_count, get_unread_counts} from "../left_sidebar/unread_counts.ts";
import type {AppState} from "../state/types.ts";

export type ViewKind = "inbox" | "recent" | "drafts" | "scheduled";

export function view_name(view: ViewKind): string {
    return {
        inbox: () => $t({defaultMessage: "Inbox"}),
        recent: () => $t({defaultMessage: "Recent conversations"}),
        drafts: () => $t({defaultMessage: "Drafts"}),
        scheduled: () => $t({defaultMessage: "Scheduled messages"}),
    }[view]();
}

// The web app shows scheduled messages in an overlay, which has no
// description.
function view_description(view: ViewKind): string | undefined {
    return {
        inbox: () => $t({defaultMessage: "Overview of your conversations with unread messages."}),
        recent: () => $t({defaultMessage: "Overview of ongoing conversations."}),
        drafts: () => $t({defaultMessage: "Messages you started but have not sent yet."}),
        scheduled: () => undefined,
    }[view]();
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
                    <Match when={props.view === "scheduled"}>
                        <CalendarIcon class="app-icon" />
                    </Match>
                </Switch>
            </span>
            <h1 class="narrow-title-name">{view_name(props.view)}</h1>
            <Show when={view_description(props.view)}>
                {(description) => <p class="narrow-title-description">{description()}</p>}
            </Show>
        </div>
    );
}
