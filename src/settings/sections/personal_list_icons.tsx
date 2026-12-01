// The line icons of the personal settings lists' row actions, from
// Lucide (see THIRDPARTY), as the rest of the Frosted look. Drawn
// inline so that they take the text color, and hidden from screen
// readers; the buttons that hold them carry labels.

import type {JSX} from "@solidjs/web";

type IconProps = {class: string};

function LineIcon(props: IconProps & {children: JSX.Element}): JSX.Element {
    return (
        <svg
            class={props.class}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
        >
            {props.children}
        </svg>
    );
}

export function TrashIcon(props: IconProps): JSX.Element {
    return (
        <LineIcon class={props.class}>
            <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6" />
        </LineIcon>
    );
}

export function DownloadIcon(props: IconProps): JSX.Element {
    return (
        <LineIcon class={props.class}>
            <path d="M12 15V3M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5" />
        </LineIcon>
    );
}

export function LinkIcon(props: IconProps): JSX.Element {
    return (
        <LineIcon class={props.class}>
            <path d="M9 17H7A5 5 0 0 1 7 7h2M15 7h2a5 5 0 1 1 0 10h-2M8 12h8" />
        </LineIcon>
    );
}

export function UploadIcon(props: IconProps): JSX.Element {
    return (
        <LineIcon class={props.class}>
            <path d="M12 3v12M17 8l-5-5-5 5M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        </LineIcon>
    );
}

export function UserCogIcon(props: IconProps): JSX.Element {
    return (
        <LineIcon class={props.class}>
            <path d="M10 15H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <circle cx="18" cy="18" r="3" />
            <path d="m19.5 14.3-.4.9M16.9 20.8l-.4.9M21.7 19.5l-.9-.4M15.2 16.9l-.9-.4M21.7 16.5l-.9.4M15.2 19.1l-.9.4M19.5 21.7l-.4-.9M16.9 15.2l-.4-.9" />
        </LineIcon>
    );
}

export function UserXIcon(props: IconProps): JSX.Element {
    return (
        <LineIcon class={props.class}>
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="m17 8 5 5M22 8l-5 5" />
        </LineIcon>
    );
}

export function UserPlusIcon(props: IconProps): JSX.Element {
    return (
        <LineIcon class={props.class}>
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M19 8v6M22 11h-6" />
        </LineIcon>
    );
}

export function CopyIcon(props: IconProps): JSX.Element {
    return (
        <LineIcon class={props.class}>
            <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
            <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
        </LineIcon>
    );
}

export function RefreshIcon(props: IconProps): JSX.Element {
    return (
        <LineIcon class={props.class}>
            <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5" />
        </LineIcon>
    );
}

export function CheckIcon(props: IconProps): JSX.Element {
    return (
        <LineIcon class={props.class}>
            <path d="M20 6 9 17l-5-5" />
        </LineIcon>
    );
}
