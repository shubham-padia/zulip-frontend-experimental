// The handle at the start of a row that can be moved: the up and down
// arrow keys move the row by a step. The row, or the handle through
// the attributes it takes, is what can be dragged.

import "./row_move_handle.css";

import type {JSX} from "@solidjs/web";
import {omit} from "solid-js";

import {GripIcon} from "../icons.tsx";

export function RowMoveHandle(
    props: {
        label: string;
        tooltip?: string;
        on_move: (step: -1 | 1, handle: HTMLButtonElement) => void;
    } & Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "children" | "onKeyDown">,
): JSX.Element {
    const attributes = omit(props, "label", "tooltip", "on_move", "class");
    return (
        <button
            type="button"
            {...attributes}
            class={["row-move-handle", props.class]}
            aria-label={props.label}
            data-tooltip={props.tooltip}
            onKeyDown={(event) => {
                if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                    event.preventDefault();
                    props.on_move(event.key === "ArrowUp" ? -1 : 1, event.currentTarget);
                }
            }}
        >
            <GripIcon class="row-move-icon" />
        </button>
    );
}
