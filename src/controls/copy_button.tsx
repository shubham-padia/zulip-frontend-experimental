// The app's copy buttons, as zulip/zulip's copy-button icons with
// copied_tooltip.show_copied_confirmation (Apache-2.0): a click copies
// the text, and the button shows a check and "Copied!" for a moment.

import "./copy_button.css";

import type {JSX} from "@solidjs/web";
import type {Component} from "solid-js";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {CheckIcon, CopyIcon} from "../icons.tsx";

import {create_copied_state} from "./copied_state.ts";
import {IconButton} from "./icon_button.tsx";
import type {IconButtonSize} from "./icon_button.tsx";

export function CopyButton(props: {
    text: string;
    label: string;
    // An icon other than the copy icon, such as for a link.
    icon?: Component<{class: string}>;
    size?: IconButtonSize;
    class?: string;
}): JSX.Element {
    const {copied, copy} = create_copied_state();
    return (
        <IconButton
            class={["copy-button", props.class]}
            label={props.label}
            tooltip={copied() ? false : props.label}
            icon={copied() ? CheckIcon : (props.icon ?? CopyIcon)}
            size={props.size ?? "normal"}
            onClick={() => {
                void (async () => {
                    try {
                        await copy(props.text);
                    } catch {
                        // The browser refused; nothing was copied.
                    }
                })();
            }}
        >
            <Show when={copied()}>
                <span class="copy-button-copied" role="status">
                    {$t({defaultMessage: "Copied!"})}
                </span>
            </Show>
        </IconButton>
    );
}
