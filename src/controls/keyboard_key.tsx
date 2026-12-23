import type {JSX} from "@solidjs/web";

import "./keyboard_key.css";

// The name of a key in a sentence.
export function KeyboardKey(props: {children: JSX.Element}): JSX.Element {
    return <kbd class="keyboard-key">{props.children}</kbd>;
}
