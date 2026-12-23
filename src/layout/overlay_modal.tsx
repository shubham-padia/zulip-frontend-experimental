import type {JSX} from "@solidjs/web";
import {merge} from "solid-js";

import {Modal} from "./modal.tsx";
import type {ModalProps} from "./modal.tsx";
import {use_overlay_escape} from "./overlay_escape.ts";

// The modal of a full-screen overlay, such as the channels overlay.
export function OverlayModal(props: ModalProps): JSX.Element {
    let dialog: HTMLDialogElement | undefined;
    use_overlay_escape(
        () => dialog,
        () => {
            props.on_close();
        },
    );
    return (
        <Modal
            {...merge(props, {
                on_open(element: HTMLDialogElement) {
                    dialog = element;
                    props.on_open?.(element);
                },
            })}
        />
    );
}
