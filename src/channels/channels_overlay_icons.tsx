// The line icons of the Channels overlay's sort buttons and traffic
// estimate, from Lucide (see THIRDPARTY), as the rest of the Frosted
// look. Hidden from screen readers; what holds them carries a label.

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

// Lucide's arrow-down-a-z.
export function SortByNameIcon(props: IconProps): JSX.Element {
    return (
        <LineIcon class={props.class}>
            <path d="m3 16 4 4 4-4M7 20V4M20 8h-5M15 10V6.5a2.5 2.5 0 0 1 5 0V10M15 14h5l-5 6h5" />
        </LineIcon>
    );
}

// Lucide's chart-column.
export function TrafficIcon(props: IconProps): JSX.Element {
    return (
        <LineIcon class={props.class}>
            <path d="M3 3v16a2 2 0 0 0 2 2h16M18 17V9M13 17V5M8 17v-3" />
        </LineIcon>
    );
}
