// The turning ring of what is being loaded or sent. What it stands
// for is up to the element around it, with role="status" and a text.

import "./spinner.css";

import type {JSX} from "@solidjs/web";

export function Spinner(props: {
    class?: string;
    // Beside a line of text.
    small?: boolean;
}): JSX.Element {
    return (
        <span
            class={["spinner", {"spinner-small": props.small === true}, props.class]}
            aria-hidden="true"
        />
    );
}
