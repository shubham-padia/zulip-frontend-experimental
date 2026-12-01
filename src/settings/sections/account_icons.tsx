// Line icons of the profile and account settings, from Lucide (see
// THIRDPARTY), drawn as src/icons.tsx draws its icons.

import type {JSX} from "@solidjs/web";

function Icon(props: {class: string; children: JSX.Element}): JSX.Element {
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

export function EditIcon(props: {class: string}): JSX.Element {
    return (
        <Icon class={props.class}>
            <path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
            <path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z" />
        </Icon>
    );
}

export function ExternalLinkIcon(props: {class: string}): JSX.Element {
    return (
        <Icon class={props.class}>
            <path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
        </Icon>
    );
}

export function CopyIcon(props: {class: string}): JSX.Element {
    return (
        <Icon class={props.class}>
            <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
            <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
        </Icon>
    );
}
