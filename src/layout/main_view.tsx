// The views that are not a narrow, such as the Inbox, each under its
// title.

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch} from "solid-js";

import {DraftsView} from "../drafts/drafts_view.tsx";
import {$t} from "../i18n.ts";
import {LinkOffIcon, navigation_icons} from "../icons.tsx";
import {InboxChannelView} from "../inbox/inbox_channel_view.tsx";
import {InboxView} from "../inbox/inbox_ui.tsx";
import type {Narrow} from "../narrow_url.ts";
import {RecentView} from "../recent_view/recent_view_ui.tsx";
import {RemindersView} from "../reminders/reminders_view.tsx";
import {ScheduledMessagesView} from "../scheduled_messages/scheduled_messages_view.tsx";
import {CenteredPageSteps} from "../views/centered_page.tsx";
import {ErrorPage} from "../views/error_page.tsx";
import {NextStepLink} from "../views/next_steps.tsx";
import {ViewErrorBoundary} from "../views/view_error_boundary.tsx";
import type {ViewKind} from "../views/view_title.tsx";
import {ViewTitle} from "../views/view_title.tsx";

import {NarrowTitle} from "./narrow_title.tsx";
import {SheetTitle} from "./sheet_title.tsx";

export type ChannelNarrow = Extract<Narrow, {kind: "channel"}>;

export function MainView(props: {
    view: ViewKind | undefined;
    // The channel of the Inbox view of one channel.
    channel_narrow: ChannelNarrow | undefined;
    // The last narrow shown, whose drafts the drafts view lists first.
    previous_narrow: Narrow | undefined;
    // Whether the Inbox opens conversations beside its list.
    opens_beside: boolean;
    // The conversation that is open from the Inbox. It takes the place
    // of the list where there is no room for both.
    open_narrow: Narrow | undefined;
}): JSX.Element {
    return (
        <div
            class={[
                "message-sheet message-sheet-with-list",
                {
                    "list-pane": props.opens_beside,
                    "list-behind-conversation":
                        !props.opens_beside && props.open_narrow !== undefined,
                },
            ]}
            role={props.opens_beside ? "region" : undefined}
            aria-label={props.opens_beside ? $t({defaultMessage: "Inbox"}) : undefined}
        >
            <Show
                when={props.view}
                fallback={
                    <Show when={props.channel_narrow}>
                        {(narrow) => (
                            <SheetTitle>
                                <NarrowTitle narrow={narrow()} />
                            </SheetTitle>
                        )}
                    </Show>
                }
            >
                {(view) => (
                    <SheetTitle>
                        <ViewTitle view={view()} />
                    </SheetTitle>
                )}
            </Show>
            <ViewErrorBoundary
                view_key={props.view ?? `channel ${String(props.channel_narrow?.channel_id)}`}
            >
                <Switch
                    fallback={
                        <ErrorPage
                            icon={LinkOffIcon}
                            title={$t({defaultMessage: "Invalid URL"})}
                            title_is_heading
                        >
                            <CenteredPageSteps>
                                <NextStepLink icon={navigation_icons.combined_feed} href="#feed">
                                    {$t({defaultMessage: "Go to combined feed"})}
                                </NextStepLink>
                            </CenteredPageSteps>
                        </ErrorPage>
                    }
                >
                    <Match when={props.view === "inbox"}>
                        <InboxView
                            opens_beside={props.opens_beside}
                            open_narrow={props.open_narrow}
                        />
                    </Match>
                    <Match when={props.channel_narrow}>
                        {(current) => <InboxChannelView channel_id={current().channel_id} />}
                    </Match>
                    <Match when={props.view === "recent"}>
                        <RecentView />
                    </Match>
                    <Match when={props.view === "drafts"}>
                        <DraftsView previous_narrow={props.previous_narrow} />
                    </Match>
                    <Match when={props.view === "scheduled"}>
                        <ScheduledMessagesView />
                    </Match>
                    <Match when={props.view === "reminders"}>
                        <RemindersView />
                    </Match>
                </Switch>
            </ViewErrorBoundary>
        </div>
    );
}
