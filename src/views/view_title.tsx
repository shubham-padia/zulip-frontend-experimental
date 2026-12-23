// The navbar title and the browser tab title of Inbox, Recent
// conversations, Drafts, Scheduled messages and Reminders, as the web app's
// message_view_header for them.

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch} from "solid-js";

import {$t} from "../i18n.ts";
import {navigation_icons} from "../icons.tsx";
import {TitleDescription} from "../layout/title_parts.tsx";
import type {AppState} from "../state/types.ts";
import {tab_title_unread_prefix} from "../state/unread_counts.ts";

export type ViewKind = "inbox" | "recent" | "drafts" | "scheduled" | "reminders";

export function view_name(view: ViewKind): string {
    return {
        inbox: () => $t({defaultMessage: "Inbox"}),
        recent: () => $t({defaultMessage: "Recent conversations"}),
        drafts: () => $t({defaultMessage: "Drafts"}),
        scheduled: () => $t({defaultMessage: "Scheduled messages"}),
        reminders: () => $t({defaultMessage: "Reminders"}),
    }[view]();
}

// The web app shows scheduled messages and reminders in overlays,
// which have no description.
function view_description(view: ViewKind): string | undefined {
    return {
        inbox: () => $t({defaultMessage: "Overview of your conversations with unread messages."}),
        recent: () => $t({defaultMessage: "Overview of ongoing conversations."}),
        drafts: () => $t({defaultMessage: "Messages you started but have not sent yet."}),
        scheduled: () => undefined,
        reminders: () => undefined,
    }[view]();
}

function view_help_path(view: ViewKind): string | undefined {
    return {
        inbox: "/help/inbox",
        recent: "/help/recent-conversations",
        drafts: "/help/view-and-edit-your-message-drafts",
        scheduled: undefined,
        reminders: undefined,
    }[view];
}

// The browser tab's title, as narrow_document_title's, such as
// "(3) Inbox - Zulip Dev - Zulip".
export function view_document_title(
    view: ViewKind,
    state: AppState,
    prefix = tab_title_unread_prefix(state),
): string {
    return `${prefix}${view_name(view)} - ${state.realm.realm_name} - Zulip`;
}

// Uses the narrow title's classes, so that it looks the same.
export function ViewTitle(props: {view: ViewKind}): JSX.Element {
    return (
        <div class="narrow-title">
            <span class="narrow-title-icon">
                <Switch>
                    <Match when={props.view === "inbox"}>
                        <navigation_icons.inbox class="app-icon" />
                    </Match>
                    <Match when={props.view === "recent"}>
                        <navigation_icons.recent class="app-icon" />
                    </Match>
                    <Match when={props.view === "drafts"}>
                        <navigation_icons.drafts class="app-icon" />
                    </Match>
                    <Match when={props.view === "scheduled"}>
                        <navigation_icons.scheduled class="app-icon" />
                    </Match>
                    <Match when={props.view === "reminders"}>
                        <navigation_icons.reminders class="app-icon" />
                    </Match>
                </Switch>
            </span>
            <h1 class="narrow-title-name">{view_name(props.view)}</h1>
            <Show when={view_description(props.view)}>
                {(description) => (
                    <TitleDescription
                        description={description()}
                        help_path={view_help_path(props.view)}
                    />
                )}
            </Show>
        </div>
    );
}
