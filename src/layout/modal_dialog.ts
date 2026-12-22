// Opens a dialog over the page, and returns what closes it again and
// gives the focus back to what had it, such as the button that opened
// it. For the onSettled of a component that shows the dialog.
//
// The dialog must close before the focus moves: while it is open,
// everything outside it is inert, and focusing it does nothing.
export function open_modal_dialog(
    dialog: HTMLDialogElement,
    opener: Element | null | undefined = document.activeElement,
): () => void {
    try {
        dialog.showModal();
    } catch {
        // Without showModal, as in the unit tests' DOM, it opens in
        // place.
        dialog.open = true;
    }
    return () => {
        try {
            dialog.close();
        } catch {
            dialog.open = false;
        }
        if (opener instanceof HTMLElement && opener.isConnected) {
            opener.focus({preventScroll: true});
        }
    };
}
