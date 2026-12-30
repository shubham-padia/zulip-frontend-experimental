// The page's first stop for the Tab key, which goes past the navbar
// and the left sidebar's many controls to the main column. It shows
// only while it has the focus.

import "./skip_link.css";

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";

// The element takes focus only from here, so that a click in it leaves
// the focus alone.
export function focus_once(element: HTMLElement): void {
    element.tabIndex = -1;
    element.addEventListener(
        "blur",
        () => {
            element.removeAttribute("tabindex");
        },
        {once: true},
    );
    element.focus();
}

// A button, since the location's hash names the current view.
export function SkipLink(props: {target: () => HTMLElement | undefined}): JSX.Element {
    return (
        <button
            type="button"
            class="skip-link"
            onClick={() => {
                const target = props.target();
                if (target !== undefined) {
                    focus_once(target);
                }
            }}
        >
            {$t({defaultMessage: "Skip to main content"})}
        </button>
    );
}
