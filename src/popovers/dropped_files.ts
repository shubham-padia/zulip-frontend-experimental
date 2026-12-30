// Calls on_drop as files are dropped anywhere on the page, and returns
// what stops that. No press comes before such a drop, so that a popover
// that closes on a press outside has to close on this too: the user goes
// on in the message that takes the files.
export function watch_dropped_files(on_drop: () => void): () => void {
    const handle_drop = (event: DragEvent): void => {
        if (event.dataTransfer?.types.includes("Files") === true) {
            on_drop();
        }
    };
    document.addEventListener("drop", handle_drop, {capture: true});
    return () => {
        document.removeEventListener("drop", handle_drop, true);
    };
}
