// A button that turns a filter on or off, with a sign
// that is recognized before its word is read.

import "./filter_chip.css";

import type {JSX} from "@solidjs/web";
import {omit} from "solid-js";

import type {IconComponent} from "../icons.tsx";

export function FilterChip(
    props: {
        icon: IconComponent;
        label: string;
        is_on: boolean;
    } & Omit<
        JSX.ButtonHTMLAttributes<HTMLButtonElement>,
        "type" | "class" | "children" | "aria-pressed"
    >,
): JSX.Element {
    const attributes = omit(props, "icon", "label", "is_on");
    return (
        <button
            {...attributes}
            type="button"
            class="filter-chip"
            aria-pressed={props.is_on ? "true" : "false"}
        >
            {props.icon({class: "filter-chip-icon"})}
            {props.label}
        </button>
    );
}
