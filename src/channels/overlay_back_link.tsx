// The way back to the list from what is open beside it, in the header
// of the channels and groups overlays where only one of them fits.

import type {JSX} from "@solidjs/web";

import {ChevronRightIcon} from "../icons.tsx";

export function OverlayBackLink(props: {href: string; label: string}): JSX.Element {
    return (
        <a
            class="channels-overlay-close channels-overlay-back"
            href={props.href}
            aria-label={props.label}
        >
            <ChevronRightIcon class="channels-overlay-close-icon channels-overlay-back-icon" />
        </a>
    );
}
