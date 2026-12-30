// The compose box's banners about scheduling, as zulip/zulip's
// scheduled_messages_ui.show_message_unscheduled_banner
// (Apache-2.0).

import "./schedule_banner.css";

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch} from "solid-js";

import {Button} from "../controls/button.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";

import {format_send_at_time} from "./scheduled_messages_data.ts";

export type ScheduleBannerState =
    // The message is back in the box, no longer scheduled.
    {kind: "unscheduled"; timestamp: number} | {kind: "error"; message: string};

export function ScheduleBanner(props: {
    banner: ScheduleBannerState;
    // Says which files the scheduled message will not have.
    without_files: string | undefined;
    on_schedule: (timestamp: number) => void;
    on_dismiss: () => void;
}): JSX.Element {
    const {state} = use_app();
    const deliver_at = (timestamp: number): string =>
        format_send_at_time(timestamp, state.user_settings.twenty_four_hour_time);

    return (
        <div
            class={[
                "compose-schedule-banner",
                {"compose-schedule-banner-error": props.banner.kind === "error"},
            ]}
            role={props.banner.kind === "error" ? "alert" : "status"}
        >
            <Switch>
                <Match when={props.banner.kind === "unscheduled" ? props.banner : undefined}>
                    {(banner) => (
                        <>
                            <p class="compose-schedule-banner-text">
                                {$t({
                                    defaultMessage:
                                        "This message is no longer scheduled to be sent.",
                                })}
                                <Show when={props.without_files}>
                                    {(words) => (
                                        <span class="compose-schedule-banner-note">{words()}</span>
                                    )}
                                </Show>
                            </p>
                            <Button
                                variant="quiet"
                                size="small"
                                onClick={() => {
                                    props.on_schedule(banner().timestamp);
                                }}
                            >
                                {$t(
                                    {defaultMessage: "Schedule for {deliver_at}"},
                                    {deliver_at: deliver_at(banner().timestamp)},
                                )}
                            </Button>
                        </>
                    )}
                </Match>
                <Match when={props.banner.kind === "error" ? props.banner : undefined}>
                    {(banner) => <p class="compose-schedule-banner-text">{banner().message}</p>}
                </Match>
            </Switch>
            <IconButton
                class="compose-schedule-banner-dismiss"
                label={$t({defaultMessage: "Dismiss"})}
                icon={CloseIcon}
                size="small"
                tone="inherit"
                onClick={() => {
                    props.on_dismiss();
                }}
            />
        </div>
    );
}
