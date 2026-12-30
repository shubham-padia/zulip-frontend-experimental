// As zulip/zulip's echo.ts, a message that is not sent at once says
// so in place of its time.

import "./sending_notice.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal, onSettled} from "solid-js";

import {Spinner} from "../controls/spinner.tsx";
import {$t} from "../i18n.ts";

// Long enough that nothing flashes at the usual message.
export const SENDING_NOTICE_DELAY_MS = 1000;

export function SendingNotice(props: {
    // Only the spinner, to fit beside a message that follows another
    // of the same sender.
    short?: boolean;
}): JSX.Element {
    const [shown, set_shown] = createSignal(false);
    onSettled(() => {
        const timer = setTimeout(() => {
            set_shown(true);
        }, SENDING_NOTICE_DELAY_MS);
        return () => {
            clearTimeout(timer);
        };
    });
    const label = (): string => $t({defaultMessage: "Sending…"});
    return (
        <Show when={shown()}>
            <span
                class="message-sending-notice"
                role={props.short === true ? "img" : undefined}
                aria-label={props.short === true ? label() : undefined}
                data-tooltip={$t({
                    defaultMessage:
                        "This message will remain saved in your drafts until it is successfully sent.",
                })}
            >
                <Show when={props.short === true} fallback={label()}>
                    <Spinner small />
                </Show>
            </span>
        </Show>
    );
}
