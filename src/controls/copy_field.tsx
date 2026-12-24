// A key, a link or an address to copy, joined with its button in one
// field. The text stays there to copy by hand where the browser
// refuses.

import "./copy_field.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {CheckIcon, CopyIcon} from "../icons.tsx";

import {create_copied_state} from "./copied_state.ts";

export function CopyField(props: {
    text: string;
    // What the button does, such as "Copy link".
    label: string;
    // Shows the text in another way, such as a link.
    children?: JSX.Element;
}): JSX.Element {
    const {copied, copy} = create_copied_state();
    return (
        <div class="copy-field">
            {props.children ?? <code class="copy-field-text">{props.text}</code>}
            <button
                type="button"
                class={["copy-field-button", {"copy-field-button-copied": copied()}]}
                disabled={props.text === ""}
                aria-label={props.label}
                data-tooltip={props.label}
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
                <Show when={copied()} fallback={<CopyIcon class="copy-field-icon" />}>
                    <CheckIcon class="copy-field-icon" />
                </Show>
            </button>
            <span class="visually-hidden" role="status">
                {copied() ? $t({defaultMessage: "Copied!"}) : ""}
            </span>
        </div>
    );
}
