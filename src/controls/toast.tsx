// Where a toast shows, near the bottom of the window. The region is
// always there, as screen readers only read what changes in one they
// know. Inside it goes an element of the class "toast", with a
// "toast-text" and, if the user can do something, a "toast-action".
// The regions share one stack, so that toasts that show at once don't
// cover each other.

import "./toast.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";

function toast_stack(): HTMLElement {
    const existing = document.querySelector<HTMLElement>("body > .toast-stack");
    if (existing !== null) {
        return existing;
    }
    const stack = document.createElement("div");
    stack.className = "toast-stack";
    document.body.append(stack);
    return stack;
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
