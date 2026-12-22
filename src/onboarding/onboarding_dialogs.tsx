// The dialogs that introduce the app to a new user, one at a time, as
// zulip/zulip's web/src/onboarding_steps.ts (Apache-2.0). Which one
// shows follows from the notices that the user has not seen, so one
// that is closed in another window closes here too.

import type {JSX} from "@solidjs/web";
import {Match, Switch, createMemo} from "solid-js";

import {use_app} from "../state/app_context.ts";
import {get_channel_info} from "../state/channel_info.ts";
import type {ViewKind} from "../views/view_title.tsx";

import {created_channel_id} from "./first_channel.ts";
import {FirstChannelDialog} from "./first_channel_dialog.tsx";
import {TourVideoDialog} from "./tour_video_dialog.tsx";
import {ViewIntroDialog} from "./view_intro_dialog.tsx";

const first_channel_notice = "first_stream_created_banner";
const tour_video_notice = "navigation_tour_video";
const view_intro_notices = {
    inbox: "intro_inbox_view_modal",
    recent: "intro_recent_view_modal",
};

export function OnboardingDialogs(props: {view: ViewKind | undefined}): JSX.Element {
    const {state, actions} = use_app();

    async function mark_as_read(name: string, reminder_delay_seconds?: number): Promise<void> {
        try {
            await actions.mark_one_time_notice_as_read(name, reminder_delay_seconds);
        } catch {
            // The next visit shows it again.
        }
    }

    const tour_video_url = createMemo(() =>
        state.one_time_notices[tour_video_notice] === true
            ? (state.navigation_tour_video_url ?? undefined)
            : undefined,
    );
    const first_channel = createMemo(() => {
        const channel_id = created_channel_id();
        return channel_id !== undefined && state.one_time_notices[first_channel_notice] === true
            ? get_channel_info(state, channel_id)
            : undefined;
    });
    const introduced_view = createMemo(() => {
        const view = props.view;
        return (view === "inbox" || view === "recent") &&
            state.one_time_notices[view_intro_notices[view]] === true
            ? view
            : undefined;
    });

    return (
        <Switch>
            <Match when={tour_video_url()}>
                {(video_url) => (
                    <TourVideoDialog
                        video_url={video_url()}
                        on_close={(reminder_delay_seconds) => {
                            void mark_as_read(tour_video_notice, reminder_delay_seconds);
                        }}
                    />
                )}
            </Match>
            <Match when={first_channel()}>
                {(channel) => (
                    <FirstChannelDialog
                        channel={channel()}
                        on_close={() => {
                            void mark_as_read(first_channel_notice);
                        }}
                    />
                )}
            </Match>
            <Match when={introduced_view()}>
                {(view) => (
                    <ViewIntroDialog
                        view={view()}
                        on_close={() => {
                            void mark_as_read(view_intro_notices[view()]);
                        }}
                    />
                )}
            </Match>
        </Switch>
    );
}
