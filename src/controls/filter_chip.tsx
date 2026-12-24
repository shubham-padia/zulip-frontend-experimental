// A button that turns a filter on or off, or starts one, with a sign
// that is recognized before its word is read.

import "./filter_chip.css";

import type {JSX} from "@solidjs/web";
import {omit} from "solid-js";

import type {IconComponent} from "../icons.tsx";

export function FilterChip(
    props: {
        icon: IconComponent;
        label: string;
        // Undefined for a chip that only starts a filter.
        is_on?: boolean | undefined;
    } & Omit<
        JSX.ButtonHTMLAttributes<HTMLButtonElement>,
        "type" | "class" | "children" | "aria-pressed"
    >,
): JSX.Element {
    const attributes = omit(props, "icon", "label", "is_on");
    const pressed = (): "true" | "false" | undefined => {
        if (props.is_on === undefined) {
            return undefined;
        }
        return props.is_on ? "true" : "false";
    };
    return (
        <button {...attributes} type="button" class="filter-chip" aria-pressed={pressed()}>
            {props.icon({class: "filter-chip-icon"})}
            {props.label}
        </button>
    );
}
