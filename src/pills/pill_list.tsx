// The pills of an input that takes several people, groups, channels
// or emails, with the keys of zulip/zulip's web/src/input_pill.ts
// (Apache-2.0): Backspace or the Left key at the start of the input
// focuses the last pill, as a sign that it is next to go; the Left
// and Right keys move between the pills and back to the input; and
// Backspace removes the focused one. Copying a focused pill copies
// its text.

import "./pill_list.css";

import type {JSX} from "@solidjs/web";

import {reading_order_key} from "../layout/page_direction.ts";
import type {CardTarget} from "../popovers/popover_state.ts";
import {toggle_card} from "../popovers/popover_state.ts";

function pill_elements(list: HTMLElement): HTMLElement[] {
    return [...list.querySelectorAll<HTMLElement>(":scope > [data-pill-text]")];
}

// For the keys of the input: whether the key focused the last pill.
export function focus_last_pill(event: KeyboardEvent, list: HTMLElement | undefined): boolean {
    const input = event.currentTarget;
    if (
        !(input instanceof HTMLInputElement) ||
        input.selectionStart !== 0 ||
        input.selectionEnd !== 0 ||
        !["Backspace", "ArrowLeft"].includes(reading_order_key(event.key))
    ) {
        return false;
    }
    const last = list === undefined ? undefined : pill_elements(list).at(-1);
    if (last === undefined) {
        return false;
    }
    event.preventDefault();
    last.focus();
    return true;
}

export function PillList(props: {
    // The list's name, for screen readers.
    label: string;
    ref: (element: HTMLElement) => void;
    // The input after the pills, which takes the focus back.
    input: () => HTMLInputElement | undefined;
    on_remove: (index: number) => void;
    children: JSX.Element;
}): JSX.Element {
    let list: HTMLElement | undefined;

    function on_keydown(event: KeyboardEvent): void {
        const pills = pill_elements(list!);
        const index = pills.findIndex((pill) => pill === event.target);
        if (index === -1) {
            return;
        }
        switch (reading_order_key(event.key)) {
            case "ArrowLeft":
                event.preventDefault();
                pills[Math.max(0, index - 1)]!.focus();
                break;
            case "ArrowRight":
                event.preventDefault();
                (pills[index + 1] ?? props.input())?.focus();
                break;
            case "Backspace":
            case "Delete":
                event.preventDefault();
                props.on_remove(index);
                props.input()?.focus();
                break;
        }
    }

    function on_copy(event: ClipboardEvent): void {
        const pill = pill_elements(list!).find((element) => element === document.activeElement);
        const text = pill?.dataset["pillText"];
        if (text !== undefined) {
            event.clipboardData?.setData("text/plain", text);
            event.preventDefault();
        }
    }

    return (
        <span
            ref={(element) => {
                list = element;
                props.ref(element);
            }}
            class="pill-list"
            role="list"
            aria-label={props.label}
            onKeyDown={on_keydown}
            onCopy={on_copy}
        >
            {props.children}
        </span>
    );
}

// A pill in a PillList. Its remove button is left out of the Tab
// order, since the pill itself takes the keys.
export function PillItem(props: {
    // What copying the pill copies.
    text: string;
    class?: JSX.HTMLAttributes<HTMLSpanElement>["class"];
    data?: Record<string, string> | undefined;
    disabled?: boolean | undefined;
    // What a click on the pill shows.
    card?: CardTarget | undefined;
    children: JSX.Element;
}): JSX.Element {
    function toggle(event: Event & {currentTarget: HTMLElement}): void {
        const {target, currentTarget} = event;
        if (
            props.card !== undefined &&
            target instanceof Element &&
            target.closest("button") === null
        ) {
            toggle_card(props.card, currentTarget);
        }
    }

    return (
        <span
            {...props.data}
            data-pill-text={props.text}
            class={props.class}
            role="listitem"
            tabindex={props.disabled === true ? undefined : 0}
            onClick={toggle}
            onKeyDown={(event) => {
                if (event.key === "Enter" && props.card !== undefined) {
                    event.preventDefault();
                    toggle(event);
                }
            }}
        >
            {props.children}
        </span>
    );
}
