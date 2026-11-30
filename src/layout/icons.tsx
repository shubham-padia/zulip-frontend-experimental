// Small line icons for the app's chrome. They take the text color,
// and are hidden from screen readers; their controls carry labels.

import type {JSX} from "@solidjs/web";

function Icon(props: {children: JSX.Element}): JSX.Element {
    return (
        <svg
            class="app-icon"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
        >
            {props.children}
        </svg>
    );
}

export function PanelLeftIcon(): JSX.Element {
    return (
        <Icon>
            <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2" />
            <path d="M6 2.75v10.5" />
        </Icon>
    );
}

export function CombinedFeedIcon(): JSX.Element {
    return (
        <Icon>
            <path d="M2.5 4h11M2.5 8h11M2.5 12h7" />
        </Icon>
    );
}

export function ChannelIcon(): JSX.Element {
    return (
        <Icon>
            <path d="M6.5 2 5 14M11 2 9.5 14M2.5 5.75h11M2 10.25h11" />
        </Icon>
    );
}

export function PrivateChannelIcon(): JSX.Element {
    return (
        <Icon>
            <rect x="3" y="7" width="10" height="7" rx="1.5" />
            <path d="M5.25 7V5a2.75 2.75 0 0 1 5.5 0v2" />
        </Icon>
    );
}

export function DirectMessageIcon(): JSX.Element {
    return (
        <Icon>
            <circle cx="8" cy="5.5" r="2.75" />
            <path d="M2.75 14a5.25 5.25 0 0 1 10.5 0" />
        </Icon>
    );
}

export function ChevronRightIcon(): JSX.Element {
    return (
        <Icon>
            <path d="m6 3.5 4.5 4.5L6 12.5" />
        </Icon>
    );
}
