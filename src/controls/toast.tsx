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

// Keeps toasts above an element at the bottom of the window, such as
// the open compose box, until the returned function is called.
export function keep_toasts_above(element: Element): () => void {
    const stack = toast_stack();
    function place(): void {
        const height = window.innerHeight - element.getBoundingClientRect().top;
        stack.style.setProperty("--height-below-toasts", `${height}px`);
    }
    place();
    // The unit tests' jsdom has none.
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(place);
    observer?.observe(element);
    return () => {
        observer?.disconnect();
        stack.style.removeProperty("--height-below-toasts");
    };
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
