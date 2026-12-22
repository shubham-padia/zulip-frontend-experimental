// Tab from a message's text goes to the button that sends or saves it,
// so that Tab and Enter send, as in zulip/zulip's compose box. The
// controls between them come after it on the way back, with Shift+Tab.
export function handle_tab_to_submit(
    event: KeyboardEvent,
    submit_button: HTMLButtonElement | undefined,
): boolean {
    if (
        event.key !== "Tab" ||
        event.shiftKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        submit_button === undefined ||
        submit_button.disabled
    ) {
        return false;
    }
    event.preventDefault();
    submit_button.focus();
    return true;
}
