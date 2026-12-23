// As zulip/zulip's echo.ts, a message that takes more than a few
// seconds to send shows a spinner in place of its time.

import "./slow_send_spinner.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal, onSettled} from "solid-js";

import {Spinner} from "../controls/spinner.tsx";
import {$t} from "../i18n.ts";

const SLOW_SEND_DELAY_MS = 5000;

export function SlowSendSpinner(): JSX.Element {
    const [slow, set_slow] = createSignal(false);
    onSettled(() => {
        const timer = setTimeout(() => {
            set_slow(true);
        }, SLOW_SEND_DELAY_MS);
        return () => {
            clearTimeout(timer);
        };
    });
    return (
        <Show when={slow()}>
            <span
                class="message-slow-send-spinner"
                role="img"
                aria-label={$t({defaultMessage: "Sending…"})}
                data-tooltip={$t({
                    defaultMessage:
                        "This message will remain saved in your drafts until it is successfully sent.",
                })}
            >
                <Spinner small />
            </span>
        </Show>
    );
}
