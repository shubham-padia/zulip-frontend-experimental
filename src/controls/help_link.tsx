import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {HelpIcon} from "../icons.tsx";

import "./help_link.css";

// The (?) icon that opens a help center article in a new tab.
export function HelpLink(props: {url: string}): JSX.Element {
    return (
        <a
            class="help-link"
            href={props.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={$t({defaultMessage: "Help"})}
        >
            <HelpIcon class="help-link-icon" />
        </a>
    );
}
