// A message's content as condense.ts says to show it: in full, cut
// off with "Show more", in full with "Show less", or collapsed to a
// bar, as the toggles of Zulip's message_length_toggle.hbs.

import type {JSX} from "@solidjs/web";
import {Show, createMemo, onSettled} from "solid-js";

import {$t} from "../i18n.ts";
import {ChevronDownIcon, ExpandIcon} from "../icons.tsx";
import {use_message_actions} from "../message_actions/message_actions.ts";
import {QUOTE_TOGGLED_EVENT} from "../rendered_markdown/quotes.ts";
import {use_app} from "../state/app_context.ts";
import {narrow_key} from "../state/narrow_key.ts";
import type {Message} from "../state/types.ts";

import {message_condense} from "./condense.ts";
import "./condensed_content.css";

// The content in the box that condense.ts measures and cuts off.
function MeasuredContent(props: {
    message: Message;
    condensed: boolean;
    children: JSX.Element;
}): JSX.Element {
    const condense = message_condense(use_app());
    const message_actions = use_message_actions();
    let inner: HTMLDivElement | undefined;
    onSettled(() => {
        if (inner === undefined) {
            return undefined;
        }
        const narrow = message_actions === undefined ? "" : narrow_key(message_actions.narrow);
        const on_quote_toggled = (event: Event): void => {
            if (event.target instanceof Element) {
                condense.toggle_quote(props.message, event.target);
            }
        };
        inner.addEventListener(QUOTE_TOGGLED_EVENT, on_quote_toggled);
        const stop_observing = condense.observe(inner, props.message, narrow);
        return () => {
            inner?.removeEventListener(QUOTE_TOGGLED_EVENT, on_quote_toggled);
            stop_observing();
        };
    });
    return (
        <div class={["message-length-clip", {"message-length-condensed": props.condensed}]}>
            <div
                class="message-length-inner"
                ref={(element) => {
                    inner = element;
                }}
            >
                {props.children}
            </div>
        </div>
    );
}

export function CondensedContent(props: {message: Message; children: JSX.Element}): JSX.Element {
    const app = use_app();
    const condense = message_condense(app);
    const message_actions = use_message_actions();
    const length = createMemo(() => condense.length(props.message));

    function select(): void {
        message_actions?.select(props.message.id);
    }

    // The content stays mounted while it changes between condensed,
    // expanded and in full, so that its images do not load again.
    const has_toggle = (): boolean => length() === "condensed" || length() === "expanded";
    return (
        <Show
            when={length() === "collapsed"}
            fallback={
                <>
                    <MeasuredContent message={props.message} condensed={length() === "condensed"}>
                        {props.children}
                    </MeasuredContent>
                    <Show when={has_toggle()}>
                        <button
                            type="button"
                            class={[
                                "message-length-toggle",
                                length() === "condensed" ? "message-expander" : "message-condenser",
                            ]}
                            aria-expanded={length() === "expanded" ? "true" : "false"}
                            data-tooltip={
                                length() === "condensed"
                                    ? $t({defaultMessage: "Show more"})
                                    : $t({defaultMessage: "Show less"})
                            }
                            data-tooltip-hotkey="-"
                            onClick={() => {
                                select();
                                if (length() === "condensed") {
                                    condense.expand(props.message);
                                } else {
                                    condense.condense(props.message);
                                }
                            }}
                        >
                            <ChevronDownIcon class="message-length-icon" />
                            {length() === "condensed"
                                ? $t({defaultMessage: "Show more"})
                                : $t({defaultMessage: "Show less"})}
                        </button>
                    </Show>
                </>
            }
        >
            <button
                type="button"
                class="message-collapsed-bar message-expander"
                data-tooltip={$t({defaultMessage: "Show more"})}
                data-tooltip-hotkey="-"
                onClick={() => {
                    select();
                    condense.expand(props.message);
                }}
            >
                <ExpandIcon class="message-length-icon" />
                {$t({defaultMessage: "Show more"})}
            </button>
        </Show>
    );
}
