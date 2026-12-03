// The compose box's banners about scheduling, as zulip/zulip's
// success_message_scheduled_banner.hbs and
// scheduled_messages_ui.show_message_unscheduled_banner
// (Apache-2.0).

import "./schedule_banner.css";

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createEffect} from "solid-js";

import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";

import {
    MINIMUM_SCHEDULED_MESSAGE_DELAY_SECONDS,
    format_send_at_time,
} from "./scheduled_messages_data.ts";

export type ScheduleBannerState =
    // The message was scheduled; Undo takes it back to the box.
    | {
          kind: "scheduled";
          scheduled_message_id: number;
          timestamp: number;
          // Whether the user picked a time sooner than the server
          // allows, so that it was moved later.
          below_minimum: boolean;
      }
    // The message is back in the box, no longer scheduled.
    | {kind: "unscheduled"; timestamp: number}
    // The box edits a scheduled message, which stays scheduled until
    // saved or sent.
    | {kind: "editing"; timestamp: number}
    | {kind: "error"; message: string};

export function ScheduleBanner(props: {
    banner: ScheduleBannerState;
    on_undo: (scheduled_message_id: number) => void;
    on_schedule: (timestamp: number) => void;
    on_dismiss: () => void;
}): JSX.Element {
    const {state} = use_app();
    const deliver_at = (timestamp: number): string =>
        format_send_at_time(timestamp, state.user_settings.twenty_four_hour_time);

    // As the web app, the success banner goes once its message is
    // deleted, such as from the scheduled messages view.
    createEffect(
        () => {
            const banner = props.banner;
            return banner.kind === "scheduled"
                ? state.scheduled_messages[banner.scheduled_message_id] !== undefined
                : undefined;
        },
        (exists, existed) => {
            if (exists === false && existed === true) {
                props.on_dismiss();
            }
        },
    );

    return (
        <div
            class={[
                "compose-schedule-banner",
                {"compose-schedule-banner-error": props.banner.kind === "error"},
            ]}
            role={props.banner.kind === "error" ? "alert" : "status"}
        >
            <Switch>
                <Match when={props.banner.kind === "scheduled" ? props.banner : undefined}>
                    {(banner) => (
                        <>
                            <p class="compose-schedule-banner-text">
                                <Show when={banner().below_minimum}>
                                    {$t(
                                        {
                                            defaultMessage:
                                                "Messages must be scheduled at least {minimum_scheduled_message_delay_minutes} minutes in the future.",
                                        },
                                        {
                                            minimum_scheduled_message_delay_minutes:
                                                MINIMUM_SCHEDULED_MESSAGE_DELAY_SECONDS / 60,
                                        },
                                    )}{" "}
                                </Show>
                                {$t(
                                    {
                                        defaultMessage:
                                            "Your message has been scheduled for {deliver_at}.",
                                    },
                                    {deliver_at: deliver_at(banner().timestamp)},
                                )}{" "}
                                <a class="compose-schedule-banner-link" href="#scheduled">
                                    {$t({defaultMessage: "View scheduled messages"})}
                                </a>
                            </p>
                            <button
                                type="button"
                                class="compose-schedule-banner-button"
                                onClick={() => {
                                    props.on_undo(banner().scheduled_message_id);
                                }}
                            >
                                {$t({defaultMessage: "Undo"})}
                            </button>
                        </>
                    )}
                </Match>
                <Match when={props.banner.kind === "unscheduled" ? props.banner : undefined}>
                    {(banner) => (
                        <>
                            <p class="compose-schedule-banner-text">
                                {$t({
                                    defaultMessage:
                                        "This message is no longer scheduled to be sent.",
                                })}
                            </p>
                            <button
                                type="button"
                                class="compose-schedule-banner-button"
                                onClick={() => {
                                    props.on_schedule(banner().timestamp);
                                }}
                            >
                                {$t(
                                    {defaultMessage: "Schedule for {deliver_at}"},
                                    {deliver_at: deliver_at(banner().timestamp)},
                                )}
                            </button>
                        </>
                    )}
                </Match>
                <Match when={props.banner.kind === "editing" ? props.banner : undefined}>
                    {(banner) => (
                        <>
                            <p class="compose-schedule-banner-text">
                                {$t(
                                    {
                                        defaultMessage:
                                            "You are editing a message scheduled for {deliver_at}.",
                                    },
                                    {deliver_at: deliver_at(banner().timestamp)},
                                )}
                            </p>
                            <button
                                type="button"
                                class="compose-schedule-banner-button"
                                onClick={() => {
                                    props.on_schedule(banner().timestamp);
                                }}
                            >
                                {$t({defaultMessage: "Save"})}
                            </button>
                        </>
                    )}
                </Match>
                <Match when={props.banner.kind === "error" ? props.banner : undefined}>
                    {(banner) => <p class="compose-schedule-banner-text">{banner().message}</p>}
                </Match>
            </Switch>
            <button
                type="button"
                class="compose-schedule-banner-dismiss"
                aria-label={$t({defaultMessage: "Dismiss"})}
                data-tooltip={$t({defaultMessage: "Dismiss"})}
                onClick={() => {
                    props.on_dismiss();
                }}
            >
                <CloseIcon class="compose-schedule-banner-dismiss-icon" />
            </button>
        </div>
    );
}
