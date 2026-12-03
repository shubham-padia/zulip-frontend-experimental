// The user card's copy buttons, as zulip/zulip's copy-button icons
// with copied_tooltip.show_copied_confirmation (Apache-2.0): a click
// copies the text, and the button shows a check and "Copied!" for a
// moment. The card stays open.

import type {JSX} from "@solidjs/web";
import {Show, createSignal, onSettled} from "solid-js";

import {$t} from "../i18n.ts";
import {CheckIcon, CopyIcon} from "../icons.tsx";

// As show_copied_confirmation's default timeout.
const COPIED_MS = 1000;

export function UserCardCopyButton(props: {text: string; label: string}): JSX.Element {
    const [copied, set_copied] = createSignal(false);
    let timer: ReturnType<typeof setTimeout> | undefined;
    onSettled(() => () => {
        clearTimeout(timer);
    });

    async function copy(): Promise<void> {
        try {
            await navigator.clipboard.writeText(props.text);
        } catch {
            // The browser refused; nothing was copied.
            return;
        }
        set_copied(true);
        clearTimeout(timer);
        timer = setTimeout(() => {
            set_copied(false);
        }, COPIED_MS);
    }

    return (
        <button
            type="button"
            class="user-card-copy-button"
            aria-label={props.label}
            data-tooltip={copied() ? undefined : props.label}
            onClick={() => {
                void copy();
            }}
        >
            <Show when={copied()} fallback={<CopyIcon class="user-card-copy-icon" />}>
                <CheckIcon class="user-card-copy-icon" />
            </Show>
            <Show when={copied()}>
                <span class="user-card-copied" role="status">
                    {$t({defaultMessage: "Copied!"})}
                </span>
            </Show>
        </button>
    );
}
