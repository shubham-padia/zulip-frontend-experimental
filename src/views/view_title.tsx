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

type TitledView = "recent" | "drafts" | "scheduled" | "reminders";
export type ViewKind = "inbox" | TitledView;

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
function view_description(view: TitledView): string | undefined {
    return {
        recent: () => $t({defaultMessage: "Overview of ongoing conversations."}),
        drafts: () => $t({defaultMessage: "Messages you started but have not sent yet."}),
        scheduled: () => undefined,
        reminders: () => undefined,
    }[view]();
}

function view_help_path(view: TitledView): string | undefined {
    return {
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

// The Inbox's filters are in the title's place, so that only screen
// readers get its name.
export function ViewTitle(props: {view: ViewKind}): JSX.Element {
    const titled_view = (): TitledView | undefined =>
        props.view === "inbox" ? undefined : props.view;
    return (
        <Show
            when={titled_view()}
            fallback={<h1 class="visually-hidden">{view_name(props.view)}</h1>}
        >
            {(view) => <VisibleTitle view={view()} />}
        </Show>
    );
}

// Uses the narrow title's classes, so that it looks the same.
function VisibleTitle(props: {view: TitledView}): JSX.Element {
    return (
        <div class="narrow-title">
            <span class="narrow-title-icon">
                <Switch>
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
