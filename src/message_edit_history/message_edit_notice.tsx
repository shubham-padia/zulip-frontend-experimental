// The notice on an edited or moved message, or one saving an edit,
// as zulip/zulip's edited_notice.hbs and its tooltip in
// message_list_tooltips.ts (Apache-2.0). Where the organization lets the user see the
// message's history, the notice opens it.

import "./message_edit_history.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {For, Show, createSignal, createUniqueId, onCleanup} from "solid-js";

import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";
import type {Message} from "../state/types.ts";

import {edit_history_access, edit_notice_tooltip, is_edited} from "./edit_history.ts";
import {open_edit_history} from "./edit_history_overlay.ts";

// As Frosted's tooltips: after a short hover, or at once on a
// keyboard focus.
const TOOLTIP_DELAY_MS = 380;
const TOOLTIP_GAP_PX = 6;
const TOOLTIP_EDGE_PX = 6;

// Where the tooltip goes: centered under the notice, or over it
// where there is no room below, and inside the window.
export function tooltip_position(
    anchor: {left: number; top: number; right: number; bottom: number},
    size: {width: number; height: number},
    viewport: {width: number; height: number},
): {left: number; top: number} {
    const centered = (anchor.left + anchor.right) / 2 - size.width / 2;
    const left = Math.max(
        TOOLTIP_EDGE_PX,
        Math.min(centered, viewport.width - size.width - TOOLTIP_EDGE_PX),
    );
    const below = anchor.bottom + TOOLTIP_GAP_PX;
    const top =
        below + size.height > viewport.height ? anchor.top - TOOLTIP_GAP_PX - size.height : below;
    return {left, top};
}

export function MessageEditNotice(props: {message: Message}): JSX.Element {
    const {state} = use_app();
    const tooltip_id = createUniqueId();
    const [anchor, set_anchor] = createSignal<HTMLElement | undefined>(undefined);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const can_open = (): boolean => edit_history_access(state, props.message) !== undefined;
    const label = (): string =>
        is_edited(props.message)
            ? $t({defaultMessage: "(edited)"})
            : $t({defaultMessage: "(moved)"});

    function show_later(element: HTMLElement): void {
        clearTimeout(timer);
        timer = setTimeout(() => {
            set_anchor(element);
        }, TOOLTIP_DELAY_MS);
    }

    function hide(): void {
        clearTimeout(timer);
        set_anchor(undefined);
    }
    onCleanup(() => {
        clearTimeout(timer);
    });

    const handlers = {
        onPointerEnter(event: PointerEvent & {currentTarget: HTMLElement}) {
            show_later(event.currentTarget);
        },
        onPointerLeave: hide,
        onPointerDown: hide,
        onFocus(event: FocusEvent & {currentTarget: HTMLElement}) {
            if (event.currentTarget.matches(":focus-visible")) {
                clearTimeout(timer);
                set_anchor(event.currentTarget);
            }
        },
        onBlur: hide,
    };

    return (
        <Show
            when={props.message.pending_edit === undefined}
            fallback={
                // As the web app's "SAVING" notice, until the server
                // confirms the edit.
                <span class="message-edited-notice message-edited-notice-saving">
                    ({$t({defaultMessage: "Saving"})})
                </span>
            }
        >
            <>
                <Show
                    when={can_open()}
                    fallback={
                        <span class="message-edited-notice" {...handlers}>
                            {label()}
                        </span>
                    }
                >
                    <button
                        type="button"
                        class="message-edited-notice message-edited-notice-button"
                        aria-describedby={tooltip_id}
                        {...handlers}
                        onClick={() => {
                            hide();
                            open_edit_history(state, props.message.id);
                        }}
                    >
                        {label()}
                    </button>
                </Show>
                <Show when={anchor()}>
                    {(element) => (
                        <Portal>
                            <div
                                ref={(tooltip) => {
                                    const target = element();
                                    // Placed once it has its size.
                                    queueMicrotask(() => {
                                        const position = tooltip_position(
                                            target.getBoundingClientRect(),
                                            {
                                                width: tooltip.offsetWidth,
                                                height: tooltip.offsetHeight,
                                            },
                                            {width: window.innerWidth, height: window.innerHeight},
                                        );
                                        tooltip.style.setProperty("left", `${position.left}px`);
                                        tooltip.style.setProperty("top", `${position.top}px`);
                                        tooltip.classList.add("message-edited-tooltip-shown");
                                    });
                                }}
                                id={tooltip_id}
                                class="message-edited-tooltip"
                                role="tooltip"
                            >
                                <For each={edit_notice_tooltip(state, props.message, new Date())}>
                                    {(line) => (
                                        <div class="message-edited-tooltip-line">{line}</div>
                                    )}
                                </For>
                            </div>
                        </Portal>
                    )}
                </Show>
            </>
        </Show>
    );
}
