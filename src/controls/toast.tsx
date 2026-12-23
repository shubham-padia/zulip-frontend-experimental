// Where a toast shows, near the bottom of the window. The region is
// always there, as screen readers only read what changes in one they
// know. Inside it goes an element of the class "toast", with a
// "toast-text" and, if the user can do something, a "toast-action".

import "./toast.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";

export function ToastRegion(props: {children: JSX.Element}): JSX.Element {
    return (
        <Portal>
            <div class="toast-region" role="status" aria-live="polite">
                {props.children}
            </div>
        </Portal>
    );
}
