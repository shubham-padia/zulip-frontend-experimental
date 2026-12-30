// Short messages after an action, as a dark pill just above the message
// box, such as with a way to undo it. The region of each is always in
// the page, as screen readers only read what changes in one they know.
//
// Only the newest one shows. The others wait behind its "+2" button,
// which shows them all. While a pill is there, a feed at its end moves
// up by the pill's height, through --height-of-toasts, so that no
// message is hidden.

import "./toast.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Show, createSignal, flush, onSettled} from "solid-js";

import {$t} from "../i18n.ts";
import {CheckIcon, CircleAlertIcon} from "../icons.tsx";
import {is_keyboard_used} from "../keyboard_used.ts";

import {Spinner} from "./spinner.tsx";
import {keep_focus_of_toast, offer_toast_to_keyboard, watch_toast_keys} from "./toast_keys.ts";
import {keep_on_top} from "./toast_layer.ts";
import {follow_message_box} from "./toast_place.ts";

export type ToastKind = "done" | "failed" | "in_progress";

function toast_stack(): HTMLElement {
    const existing = document.querySelector<HTMLElement>(".toast-stack");
    if (existing !== null) {
        return existing;
    }
    const stack = document.createElement("div");
    stack.className = "toast-stack";
    stack.popover = "manual";
    document.body.append(stack);
    return stack;
}

// The toasts that are open, the newest last. Several can come or go
// before the signal shows it.
let toasts: readonly object[] = [];
const [open_toasts, set_open_toasts] = createSignal(toasts, {ownedWrite: true});
const [shows_all, set_shows_all] = createSignal(false, {ownedWrite: true});
let stop_following: (() => void) | undefined;

function set_toasts(new_toasts: readonly object[]): void {
    toasts = new_toasts;
    set_open_toasts(new_toasts);
    if (toasts.length <= 1) {
        set_shows_all(false);
    }
    if (toasts.length > 0) {
        if (stop_following === undefined) {
            const stack = toast_stack();
            const leave_top = keep_on_top(stack);
            const leave_box = follow_message_box(stack);
            const leave_keys = watch_toast_keys(stack);
            stop_following = () => {
                leave_keys();
                leave_box();
                leave_top();
            };
        }
    } else {
        stop_following?.();
        stop_following = undefined;
    }
}

export function ToastRegion(props: {children: JSX.Element}): JSX.Element {
    return (
        <Portal mount={toast_stack()}>
            <div class="toast-region" role="status" aria-live="polite">
                {props.children}
            </div>
        </Portal>
    );
}

// Goes in a ToastRegion.
export function Toast(props: {
    // Undefined for what is neither, such as that there is nothing
    // left to read.
    kind?: ToastKind | undefined;
    class?: string;
    children: JSX.Element;
    // Buttons and links of the class "toast-action".
    actions?: JSX.Element;
    // The pointer or the focus is on it, so it should stay.
    on_hold?: () => void;
    on_release?: () => void;
}): JSX.Element {
    const toast = {};
    onSettled(() => {
        set_toasts([...toasts, toast]);
        offer_toast_to_keyboard();
        return () => {
            set_toasts(toasts.filter((other) => other !== toast));
            keep_focus_of_toast();
        };
    });
    const is_newest = (): boolean => {
        const open = open_toasts();
        // One that opens just now is not in the list yet.
        return open.at(-1) === toast || !open.includes(toast);
    };
    return (
        <div
            class={["toast", props.class, {"toast-waiting": !is_newest() && !shows_all()}]}
            onPointerEnter={() => props.on_hold?.()}
            onPointerLeave={() => props.on_release?.()}
            onFocusIn={() => props.on_hold?.()}
            onFocusOut={() => props.on_release?.()}
        >
            <Show when={props.kind === "done"}>
                <CheckIcon class="toast-icon toast-icon-done" />
            </Show>
            <Show when={props.kind === "failed"}>
                <CircleAlertIcon class="toast-icon toast-icon-failed" />
            </Show>
            <Show when={props.kind === "in_progress"}>
                <Spinner class="toast-spinner" small />
            </Show>
            <span class="toast-text">{props.children}</span>
            <Show when={is_newest() && !shows_all() && open_toasts().length > 1}>
                <button
                    type="button"
                    class="toast-more"
                    dir="ltr"
                    aria-label={$t(
                        {defaultMessage: "Show {count} more"},
                        {count: open_toasts().length - 1},
                    )}
                    onClick={(event) => {
                        // It is about to go, and not every browser says
                        // that the focus left.
                        event.currentTarget.blur();
                        set_shows_all(true);
                        if (is_keyboard_used()) {
                            flush();
                            toast_stack().querySelector<HTMLElement>(".toast-action")?.focus();
                        }
                    }}
                >
                    {`+${open_toasts().length - 1}`}
                </button>
            </Show>
            {props.actions}
        </div>
    );
}
