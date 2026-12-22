// What every dialog does, whatever it looks like: it opens over the
// page when its component is drawn, closes with Esc or a click
// outside it, and gives the focus back to what had it. Dialog adds
// the app's look, for all but full-screen overlays.

import type {JSX} from "@solidjs/web";
import {onSettled, untrack} from "solid-js";

import {open_modal_dialog} from "./modal_dialog.ts";

export type ModalProps = {
    class?: JSX.ClassValue;
    // The dialog's name: the id of its title, or a text if it has
    // none.
    labelled_by?: string;
    label?: string | undefined;
    // Asks to close the dialog. It closes when its component is
    // removed.
    on_close: () => void;
    // Moves the focus, once the dialog is open, from its first
    // control to a better one.
    on_open?: (dialog: HTMLDialogElement) => void;
    // What the focus goes back to, if not what has it now.
    opener?: Element | null | undefined;
    // For a dialog that a stray click must not close for good.
    keep_open_on_backdrop_click?: boolean;
    on_key_down?: (event: KeyboardEvent) => void;
    children: JSX.Element;
};

export function Modal(props: ModalProps): JSX.Element {
    let dialog: HTMLDialogElement | undefined;
    // Selecting text with the mouse can end outside the dialog.
    let press_started_inside = false;

    onSettled(() => {
        const element = dialog!;
        // The dialog is opened once, with the props it has then.
        const close = open_modal_dialog(
            element,
            untrack(() => props.opener),
        );
        untrack(() => props.on_open?.(element));
        return close;
    });

    return (
        <dialog
            ref={(element) => {
                dialog = element;
            }}
            class={props.class}
            aria-label={props.label}
            aria-labelledby={props.labelled_by}
            onCancel={(event) => {
                // Closing a file picker sends this event too.
                if (event.target !== event.currentTarget) {
                    return;
                }
                event.preventDefault();
                props.on_close();
            }}
            onKeyDown={(event) => {
                props.on_key_down?.(event);
            }}
            onPointerDown={(event) => {
                press_started_inside = event.target !== event.currentTarget;
            }}
            onClick={(event) => {
                // The dialog's content fills it, so a click on the
                // dialog itself is on the backdrop.
                if (
                    event.target === event.currentTarget &&
                    !press_started_inside &&
                    props.keep_open_on_backdrop_click !== true
                ) {
                    props.on_close();
                }
            }}
        >
            {props.children}
        </dialog>
    );
}
