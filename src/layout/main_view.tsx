// The views that are not a narrow, such as the Inbox, each under its
// title.

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch} from "solid-js";

import {ButtonLink} from "../controls/button.tsx";
import {DraftsView} from "../drafts/drafts_view.tsx";
import {$t} from "../i18n.ts";
import {CircleAlertIcon} from "../icons.tsx";
import {InboxChannelView} from "../inbox/inbox_channel_view.tsx";
import {InboxView} from "../inbox/inbox_ui.tsx";
import type {Narrow} from "../narrow_url.ts";
import {RecentView} from "../recent_view/recent_view_ui.tsx";
import {RemindersView} from "../reminders/reminders_view.tsx";
import {ScheduledMessagesView} from "../scheduled_messages/scheduled_messages_view.tsx";
import {EmptyState} from "../views/empty_state.tsx";
import type {ViewKind} from "../views/view_title.tsx";
import {ViewTitle} from "../views/view_title.tsx";

import {NarrowTitle} from "./narrow_title.tsx";
import {SheetTitle} from "./sheet_title.tsx";

export type ChannelNarrow = Extract<Narrow, {kind: "channel"}>;

export function MainView(props: {
    view: ViewKind | undefined;
    // The Inbox view of one channel, whose id is undefined if the
    // channel cannot be found.
    channel_topics: {channel_id: number | undefined} | undefined;
    // That channel, as a narrow.
    channel_narrow: ChannelNarrow | undefined;
    // The last narrow shown, whose drafts the drafts view lists first.
    previous_narrow: Narrow | undefined;
}): JSX.Element {
    return (
        <div class="message-sheet message-sheet-with-list">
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
            <Switch
                fallback={
                    <EmptyState
                        icon={<CircleAlertIcon class="app-icon" />}
                        title={$t({defaultMessage: "Invalid URL"})}
                        title_is_heading
                    >
                        <ButtonLink variant="secondary" href="#feed">
                            {$t({defaultMessage: "Go to combined feed"})}
                        </ButtonLink>
                    </EmptyState>
                }
            >
                <Match when={props.view === "inbox"}>
                    <InboxView />
                </Match>
                <Match when={props.channel_topics}>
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
        </div>
    );
}
