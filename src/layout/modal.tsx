// What every dialog does, whatever it looks like: it opens over the
// page when its component is drawn, closes with Esc or a click
// outside it, and gives the focus back to what had it. Dialog adds
// the app's look, for all but full-screen overlays.

import type {JSX} from "@solidjs/web";
import {onSettled, untrack} from "solid-js";

import {create_backdrop_click} from "./backdrop_click.ts";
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
    // What Android's Back does instead, in a dialog with several pages.
    on_back?: (() => void) | undefined;
    // Moves the focus, once the dialog is open, from its first
    // control to a better one.
    on_open?: (dialog: HTMLDialogElement) => void;
    // What the focus goes back to, if not what has it now.
    opener?: Element | null | undefined;
    // For a dialog that a stray click must not close for good.
    keep_open_on_backdrop_click?: boolean;
    on_key_down?: (event: KeyboardEvent) => void;
    // Files dropped anywhere on the dialog. What is behind it gets
    // none of them.
    on_drop_files?: (files: File[]) => void;
    children: JSX.Element;
};

export function Modal(props: ModalProps): JSX.Element {
    let dialog: HTMLDialogElement | undefined;
    // The dialog's content fills it, so a click on the dialog itself
    // is on the backdrop.
    const backdrop_click = create_backdrop_click(() => {
        if (props.keep_open_on_backdrop_click !== true) {
            props.on_close();
        }
    });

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
            class={["page-colors", props.class]}
            aria-label={props.label}
            aria-labelledby={props.labelled_by}
            onCancel={(event) => {
                // Closing a file picker sends this event too.
                if (event.target !== event.currentTarget) {
                    return;
                }
                event.preventDefault();
                (props.on_back ?? props.on_close)();
            }}
            onClose={(event) => {
                // The browser closes the dialog itself at the second Back
                // in a row, where one of its pages may still have to show.
                const element = event.currentTarget;
                if (
                    event.target !== element ||
                    !element.isConnected ||
                    props.on_back === undefined
                ) {
                    return;
                }
                window.addEventListener(
                    "hashchange",
                    () => {
                        setTimeout(() => {
                            if (element.isConnected && !element.open) {
                                element.showModal();
                            }
                        }, 0);
                    },
                    {once: true},
                );
            }}
            onKeyDown={(event) => {
                props.on_key_down?.(event);
            }}
            onDragOver={(event) => {
                if (
                    props.on_drop_files !== undefined &&
                    event.dataTransfer?.types.includes("Files") === true
                ) {
                    event.preventDefault();
                }
            }}
            onDrop={(event) => {
                if (props.on_drop_files === undefined) {
                    return;
                }
                event.stopPropagation();
                const files = [...(event.dataTransfer?.files ?? [])];
                // Text may be dropped into a field.
                if (files.length > 0) {
                    event.preventDefault();
                    props.on_drop_files(files);
                }
            }}
            {...backdrop_click}
        >
            {props.children}
        </dialog>
    );
}
