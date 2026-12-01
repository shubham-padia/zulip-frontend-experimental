// The line icons of settings lists' row actions, from Lucide (see
// THIRDPARTY), as the rest of the Frosted look. Drawn inline so that
// they take the text color, and hidden from screen readers; the
// buttons that hold them carry labels.

import type {JSX} from "@solidjs/web";

type IconProps = {class: string};

function ListIcon(props: IconProps & {children: JSX.Element}): JSX.Element {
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
        <ListIcon class={props.class}>
            <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6" />
        </ListIcon>
    );
}

export function EditIcon(props: IconProps): JSX.Element {
    return (
        <ListIcon class={props.class}>
            <path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
            <path d="M18.375 2.625a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4Z" />
        </ListIcon>
    );
}

export function LinkIcon(props: IconProps): JSX.Element {
    return (
        <ListIcon class={props.class}>
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </ListIcon>
    );
}

export function GripIcon(props: IconProps): JSX.Element {
    return (
        <ListIcon class={props.class}>
            <circle cx="9" cy="5" r="1" />
            <circle cx="9" cy="12" r="1" />
            <circle cx="9" cy="19" r="1" />
            <circle cx="15" cy="5" r="1" />
            <circle cx="15" cy="12" r="1" />
            <circle cx="15" cy="19" r="1" />
        </ListIcon>
    );
}

export function FolderCogIcon(props: IconProps): JSX.Element {
    return (
        <ListIcon class={props.class}>
            <path d="M10.3 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v3.3" />
            <circle cx="18" cy="18" r="3" />
            <path d="m19.7 16.3.8-.8M15.5 20.5l.8-.8M16.3 16.3l-.8-.8M20.5 20.5l-.8-.8M21 18h1M14 18h1M18 15v-1M18 22v-1" />
        </ListIcon>
    );
}

export function UploadIcon(props: IconProps): JSX.Element {
    return (
        <ListIcon class={props.class}>
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" />
        </ListIcon>
    );
}

export function ImageIcon(props: IconProps): JSX.Element {
    return (
        <ListIcon class={props.class}>
            <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
            <circle cx="9" cy="9" r="2" />
            <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
        </ListIcon>
    );
}

export function AlertCircleIcon(props: IconProps): JSX.Element {
    return (
        <ListIcon class={props.class}>
            <circle cx="12" cy="12" r="10" />
            <path d="M12 8v4M12 16h.01" />
        </ListIcon>
    );
}
