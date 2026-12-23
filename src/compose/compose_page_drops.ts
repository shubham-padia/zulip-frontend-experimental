import {flush, onSettled} from "solid-js";

import {is_page_covered} from "../layout/page_cover.ts";

// As Zulip's upload.initialize: files dropped anywhere else in
// the app go into the message, or into an open message edit
// form, else opening the box to reply to the selected message, or
// to the narrow. An image dragged from within the page is not a
// file to upload.
export function use_page_drops(options: {
    is_open: () => boolean;
    open_box: () => void;
    on_files: (transfer: DataTransfer) => void;
}): void {
    onSettled(() => {
        let dragging_from_page = false;
        const on_dragend = (): void => {
            dragging_from_page = false;
        };
        const on_dragstart = (): void => {
            dragging_from_page = true;
            // No dragend comes from an element that is gone by then,
            // such as an image whose message scrolled away. The
            // pointer sends no events during a drag.
            document.addEventListener("pointermove", on_dragend, {once: true});
        };
        const on_dragover = (event: DragEvent): void => {
            const transfer = event.dataTransfer;
            if (
                event.defaultPrevented ||
                dragging_from_page ||
                transfer?.types.includes("Files") !== true
            ) {
                return;
            }
            // Otherwise the browser would open the file in place of
            // the app.
            event.preventDefault();
            // The user would not see it go into the message.
            if (is_page_covered()) {
                transfer.dropEffect = "none";
            }
        };
        const on_drop = (event: DragEvent): void => {
            const transfer = event.dataTransfer;
            if (
                event.defaultPrevented ||
                dragging_from_page ||
                transfer === null ||
                transfer.files.length === 0
            ) {
                return;
            }
            event.preventDefault();
            if (is_page_covered()) {
                return;
            }
            if (!options.is_open()) {
                // As Zulip, a message edit form that is open takes the
                // files instead, the last one if there are several.
                const edit_forms = document.querySelectorAll<HTMLFormElement>(
                    ".message-edit-form:has(.message-edit-textarea:not([readonly]))",
                );
                const edit_form = edit_forms[edit_forms.length - 1];
                if (edit_form !== undefined) {
                    edit_form.dispatchEvent(
                        new DragEvent("drop", {cancelable: true, dataTransfer: transfer}),
                    );
                    return;
                }
                options.open_box();
                flush();
            }
            options.on_files(transfer);
        };
        document.addEventListener("dragstart", on_dragstart);
        document.addEventListener("dragend", on_dragend);
        document.addEventListener("dragover", on_dragover);
        document.addEventListener("drop", on_drop);
        return () => {
            document.removeEventListener("dragstart", on_dragstart);
            document.removeEventListener("dragend", on_dragend);
            document.removeEventListener("pointermove", on_dragend);
            document.removeEventListener("dragover", on_dragover);
            document.removeEventListener("drop", on_drop);
        };
    });
}
