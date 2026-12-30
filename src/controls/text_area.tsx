// A field for several lines of text. Where the server renders it as
// Markdown, it has the message box's formatting buttons at its foot.

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal, onSettled} from "solid-js";

import {format_shortcut, format_text} from "../compose/compose_format.ts";
import type {FormatType} from "../compose/compose_format.ts";
import {
    apply_selection,
    has_mac_keyboard,
    textarea_selection,
} from "../compose/compose_textarea.ts";
import {FormattingButton} from "../compose/formatting_button.tsx";
import {$t} from "../i18n.ts";

import "./field.css";
import "./text_area.css";

export const text_area_formats: FormatType[] = ["bold", "italic", "link", "bulleted"];
// For Markdown that has to stay on one line.
export const one_line_formats: FormatType[] = ["bold", "italic", "link"];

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
    // The buttons at its foot. Without any, it has none.
    formats?: FormatType[];
    // The class of the box around the text and its foot.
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
    // Some forms take the text only once it is done.
    const [length, set_length] = createSignal(() => props.value.length);
    const is_mac = has_mac_keyboard();
    const format_selection = (type: FormatType): void => {
        if (field !== undefined) {
            apply_selection(field, format_text(textarea_selection(field), type));
        }
    };
    const formats = (): FormatType[] => (props.disabled === true ? [] : (props.formats ?? []));
    return (
        <div class={["text-area", props.class]}>
            <textarea
                ref={(element) => {
                    field = element;
                    props.ref?.(element);
                }}
                id={props.id}
                class="text-area-input"
                value={props.value}
                maxlength={props.maxlength}
                disabled={props.disabled}
                placeholder={props.placeholder}
                aria-label={props["aria-label"]}
                rows={min_rows()}
                onKeyDown={(event) => {
                    const format = format_shortcut(event, is_mac);
                    if (format !== undefined && formats().includes(format)) {
                        event.preventDefault();
                        format_selection(format);
                        return;
                    }
                    props.on_keydown?.(event);
                }}
                onInput={(event) => {
                    set_length(event.currentTarget.value.length);
                    props.on_input(event.currentTarget.value);
                }}
                onChange={(event) => {
                    fit_text();
                    props.on_change?.(event.currentTarget.value);
                }}
            />
            <Show when={formats().length > 0}>
                <div class="text-area-foot">
                    <For each={formats()}>
                        {(format) => (
                            <FormattingButton
                                type={format}
                                is_mac={is_mac}
                                on_format={format_selection}
                            />
                        )}
                    </For>
                    <Show when={props.maxlength}>
                        {(limit) => (
                            <span class="text-area-length">
                                <bdi>
                                    {$t(
                                        {defaultMessage: "{length} of {limit}"},
                                        {length: length(), limit: limit()},
                                    )}
                                </bdi>
                            </span>
                        )}
                    </Show>
                </div>
            </Show>
        </div>
    );
}
