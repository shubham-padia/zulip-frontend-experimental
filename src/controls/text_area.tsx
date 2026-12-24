// A field for several lines of text.

import type {JSX} from "@solidjs/web";
import {onSettled} from "solid-js";

import "./field.css";
import "./text_area.css";

export function TextArea(props: {
    ref?: (element: HTMLTextAreaElement) => void;
    id?: string;
    value: string;
    on_input: (value: string) => void;
    on_change?: (value: string) => void;
    maxlength?: number | undefined;
    disabled?: boolean;
    placeholder?: string;
    "aria-label"?: string;
    rows?: number;
    // Shows this many rows, from rows on, if the text needs them when
    // the field first shows or after it changed.
    max_rows?: number;
    class?: JSX.ClassValue;
    on_keydown?: (event: KeyboardEvent) => void;
}): JSX.Element {
    const min_rows = (): number => props.rows ?? 3;
    let field: HTMLTextAreaElement | undefined;
    const fit_text = (): void => {
        if (field === undefined || props.max_rows === undefined) {
            return;
        }
        field.rows = min_rows();
        const {lineHeight, paddingTop, paddingBottom} = getComputedStyle(field);
        const text_height =
            field.scrollHeight - Number.parseFloat(paddingTop) - Number.parseFloat(paddingBottom);
        const needed_rows = Math.ceil(text_height / Number.parseFloat(lineHeight));
        if (needed_rows > min_rows()) {
            field.rows = Math.min(needed_rows, props.max_rows);
        }
    };
    onSettled(fit_text);
    return (
        <textarea
            ref={(element) => {
                field = element;
                props.ref?.(element);
            }}
            id={props.id}
            class={["field-input text-area", props.class]}
            value={props.value}
            maxlength={props.maxlength}
            disabled={props.disabled}
            placeholder={props.placeholder}
            aria-label={props["aria-label"]}
            rows={min_rows()}
            onKeyDown={(event) => {
                props.on_keydown?.(event);
            }}
            onInput={(event) => {
                props.on_input(event.currentTarget.value);
            }}
            onChange={(event) => {
                fit_text();
                props.on_change?.(event.currentTarget.value);
            }}
        />
    );
}
