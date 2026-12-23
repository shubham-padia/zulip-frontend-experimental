// The way back to the list from what is open beside it, in the header
// of the channels and groups overlays where only one of them fits.

import type {JSX} from "@solidjs/web";

import {IconButtonLink} from "../controls/icon_button.tsx";
import {ChevronLeftIcon} from "../icons.tsx";

export function OverlayBackLink(props: {href: string; label: string}): JSX.Element {
    return (
        <IconButtonLink
            class="channels-overlay-back"
            href={props.href}
            label={props.label}
            icon={ChevronLeftIcon}
            size="large"
        />
    );
}
