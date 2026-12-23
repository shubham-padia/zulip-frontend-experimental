// Keys pressed while an input method composes text, such as Japanese
// or Chinese, choose among its words: Enter takes one and Escape drops
// it. They reach no handler of the app, which would send a message or
// close a dialog instead, as zulip/zulip's keydown_util.is_enter_event
// (Apache-2.0) does for Enter.

const INPUT_METHOD_KEY_CODE = 229;

function is_input_method_key(event: KeyboardEvent): boolean {
    return (
        event.isComposing ||
        // Safari ends the composition before the Enter that ends it.
        // Only the key's code still tells.
        // eslint-disable-next-line @typescript-eslint/no-deprecated, unicorn/prefer-keyboard-event-key
        (event.key === "Enter" && event.keyCode === INPUT_METHOD_KEY_CODE)
    );
}

// Other listeners of the window that capture still get the keys, such
// as those that note that the user is active.
export function install_input_method_keys(page: Window): void {
    page.addEventListener(
        "keydown",
        (event) => {
            if (is_input_method_key(event)) {
                event.stopPropagation();
            }
        },
        {capture: true},
    );
}
