// The welcome video that shows a new user around, as zulip/zulip's
// navigation_tour_video_modal.hbs and onboarding_steps.ts
// (Apache-2.0). Closing it in any way marks it as seen; "Watch later"
// also has Welcome Bot send a reminder with a link to it.

import "./onboarding_dialogs.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";

import {$t} from "../i18n.ts";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {SettingsButton} from "../settings/settings_controls.tsx";

const REMINDER_DELAY_SECONDS = 2 * 60 * 60;
// After this much of the video, skipping it means skipping the rest.
const FAMILIAR_AFTER_SECONDS = 30;

export function TourVideoDialog(props: {
    video_url: string;
    on_close: (reminder_delay_seconds?: number) => void;
}): JSX.Element {
    const [watched_some, set_watched_some] = createSignal(false);
    const [ended, set_ended] = createSignal(false);

    function close(): void {
        props.on_close();
    }

    return (
        <SettingsDialog
            title={$t({defaultMessage: "Welcome to Zulip!"})}
            submit_label={
                ended()
                    ? $t({defaultMessage: "Let's go!"})
                    : watched_some()
                      ? $t({defaultMessage: "Skip the rest"})
                      : $t({defaultMessage: "Skip video — I'm familiar with Zulip"})
            }
            single_button
            footer_extra={
                <>
                    <p class="tour-video-tip">
                        {$t({defaultMessage: "Tip: You can watch this video without sound."})}
                    </p>
                    <Show when={!ended()}>
                        <SettingsButton
                            variant="neutral"
                            on_click={() => {
                                props.on_close(REMINDER_DELAY_SECONDS);
                            }}
                        >
                            {$t({defaultMessage: "Watch later"})}
                        </SettingsButton>
                    </Show>
                </>
            }
            on_close={close}
            keep_open_on_backdrop_click
            over_feed
        >
            <p class="settings-dialog-text">
                {$t({
                    defaultMessage:
                        "Learn where to find everything you need to get started with this 2-minute video tour.",
                })}
            </p>
            <video
                class="tour-video"
                controls
                poster="/static/images/navigation-tour-video-thumbnail.png"
                src={props.video_url}
                aria-label={$t({defaultMessage: "Video tour of Zulip"})}
                onTimeUpdate={(event) => {
                    const {currentTime, duration} = event.currentTarget;
                    if (currentTime >= FAMILIAR_AFTER_SECONDS) {
                        set_watched_some(true);
                    }
                    // The user went back to watch some of it again.
                    if (currentTime < duration) {
                        set_ended(false);
                    }
                }}
                onEnded={(event) => {
                    set_ended(true);
                    // The button that closes the dialog is outside of
                    // the video.
                    if (document.fullscreenElement === event.currentTarget) {
                        void document.exitFullscreen();
                    }
                }}
            />
        </SettingsDialog>
    );
}
