// Copies text, also where the page is not a secure context, such as
// an organization served over plain HTTP on a local network, and so
// has no clipboard API. The web app's ClipboardJS uses the copy
// command everywhere, for the same reason.

// Runs the browser's copy command with the given formats, by MIME
// type. Returns false where the browser has no copy command.
export function copy_formats(formats: Record<string, string>, fallback_text: string): boolean {
    if (!("execCommand" in document)) {
        return false;
    }
    const focused = document.activeElement;
    // Safari copies only when something is selected, and nothing
    // outside an open modal can be.
    const selected = document.createElement("input");
    selected.value = fallback_text;
    (focused?.closest("dialog") ?? document.body).append(selected);
    selected.select();

    let is_copied = false;
    const on_copy = (event: ClipboardEvent): void => {
        for (const [type, data] of Object.entries(formats)) {
            event.clipboardData?.setData(type, data);
        }
        event.preventDefault();
        // The feed has its own handler for a copy of messages.
        event.stopImmediatePropagation();
        is_copied = true;
    };
    document.addEventListener("copy", on_copy, {capture: true});
    try {
        // eslint-disable-next-line @typescript-eslint/no-deprecated
        document.execCommand("copy");
    } finally {
        document.removeEventListener("copy", on_copy, {capture: true});
        selected.remove();
        if (focused instanceof HTMLElement && document.activeElement !== focused) {
            focused.focus({preventScroll: true});
        }
    }
    return is_copied;
}

// Throws where the browser refuses.
export async function copy_text(text: string): Promise<void> {
    if ("clipboard" in navigator) {
        await navigator.clipboard.writeText(text);
        return;
    }
    if (!copy_formats({"text/plain": text}, text)) {
        throw new Error("The browser refused to copy.");
    }
}
