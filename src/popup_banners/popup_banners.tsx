// Banners that float at the top of the message area, as zulip/zulip's
// web/src/popup_banners.ts (Apache-2.0): that the client cannot reach
// the server and when it tries again, and that it is reloading.

import "../controls/frame_banner.css";
import "./popup_banners.css";

import type {JSX} from "@solidjs/web";
import {Match, Switch, createEffect, createMemo, createSignal} from "solid-js";

import {IconButton} from "../controls/icon_button.tsx";
import {Spinner} from "../controls/spinner.tsx";
import {$t} from "../i18n.ts";
import {CircleAlertIcon, CloseIcon, InfoIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";

import {use_server_reload} from "./server_reload.ts";

// As in the web app, a retry delay shorter than this shows no
// countdown, which would flicker.
const MIN_COUNTDOWN_SECONDS = 5;

export function connection_error_label(
    retry_delay_seconds: number,
    remaining_seconds: number,
): string {
    if (retry_delay_seconds < MIN_COUNTDOWN_SECONDS) {
        return $t({defaultMessage: "Unable to connect to Zulip. Trying to reconnect soon…"});
    }
    return $t(
        {
            defaultMessage:
                "Unable to connect to Zulip. {retry_delay_secs, plural, one {Trying to reconnect in {retry_delay_secs} second…} other {Trying to reconnect in {retry_delay_secs} seconds…}}",
        },
        {retry_delay_secs: remaining_seconds},
    );
}

// Each failure brings a new status, which starts the countdown
// again, even with the same delay.
function ConnectionErrorBanner(props: {failure: {retry_delay_seconds: number}}): JSX.Element {
    const {connection} = use_app();
    const [remaining, set_remaining] = createSignal(() => props.failure.retry_delay_seconds);
    // After "Try now", the label no longer counts down, until the
    // next failure.
    const [retried_failure, set_retried_failure] = createSignal<object>();
    const retrying = (): boolean => retried_failure() === props.failure;
    createEffect(
        () => props.failure,
        ({retry_delay_seconds}) => {
            let seconds = retry_delay_seconds;
            const interval = setInterval(() => {
                if (seconds <= 1) {
                    clearInterval(interval);
                    return;
                }
                seconds -= 1;
                set_remaining(seconds);
            }, 1000);
            return () => {
                clearInterval(interval);
            };
        },
    );
    // As in the web app, the button shows that a try is under way
    // from a second before it.
    const trying = (): boolean => retrying() || remaining() <= 1;
    return (
        <>
            <span class="popup-banner-label" aria-hidden="true">
                {retrying()
                    ? connection_error_label(0, 0)
                    : connection_error_label(props.failure.retry_delay_seconds, remaining())}
            </span>
            {/* Screen readers hear the message once, not each second
                of the countdown. */}
            <span class="visually-hidden popup-banner-screen-reader-label">
                {connection_error_label(0, 0)}
            </span>
            <button
                type="button"
                class={[
                    "frame-banner-button popup-banner-button",
                    {"popup-banner-button-trying": trying()},
                ]}
                aria-busy={trying() ? "true" : "false"}
                onClick={() => {
                    set_retried_failure(props.failure);
                    connection.retry_now();
                }}
            >
                <span class="popup-banner-button-label">{$t({defaultMessage: "Try now"})}</span>
                <Spinner class="popup-banner-spinner" />
            </button>
        </>
    );
}

export function PopupBanners(): JSX.Element {
    const {connection} = use_app();
    use_server_reload();
    const failing = createMemo(() => {
        const status = connection.status();
        return status.kind === "failing" ? status : undefined;
    });
    const reloading = createMemo(() => {
        const status = connection.status();
        return status.kind === "reloading" ? status : undefined;
    });
    // As in the web app, closing the banner hides it until the next
    // failure.
    const [closed_status, set_closed_status] = createSignal<object>();
    const is_closed = (): boolean => closed_status() === connection.status();
    return (
        <div class="popup-banners">
            <Switch>
                <Match when={!is_closed() ? failing() : undefined}>
                    {(status) => (
                        <div
                            class="popup-banner frame-banner frame-banner-danger connection-error-banner frame-colors"
                            role="alert"
                        >
                            <CircleAlertIcon class="frame-banner-icon" />
                            <ConnectionErrorBanner failure={status()} />
                            <IconButton
                                class="popup-banner-close"
                                label={$t({defaultMessage: "Close"})}
                                icon={CloseIcon}
                                onClick={() => {
                                    set_closed_status(connection.status());
                                }}
                            />
                        </div>
                    )}
                </Match>
                <Match when={reloading()}>
                    {(status) => (
                        <div
                            class="popup-banner frame-banner popup-banner-info reloading-banner frame-colors"
                            role="status"
                        >
                            <InfoIcon class="frame-banner-icon" />
                            <span class="popup-banner-label">
                                {status().is_update === true
                                    ? $t({
                                          defaultMessage:
                                              "The application has been updated; Reloading…",
                                      })
                                    : $t({defaultMessage: "Reloading…"})}
                            </span>
                        </div>
                    )}
                </Match>
            </Switch>
        </div>
    );
}
