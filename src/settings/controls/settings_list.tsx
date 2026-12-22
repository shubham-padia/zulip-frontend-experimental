// The intro text of a settings list, such as the linkifiers or custom
// emoji, in the look of the "Tidy" settings redesign.

import "./settings_list.css";

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

// A paragraph of a section's intro. Adjacent ones draw one box.
export function SettingsListIntro(props: {children: JSX.Element; class?: string}): JSX.Element {
    return <p class={["settings-list-intro", props.class]}>{props.children}</p>;
}

// Translated text with one kind of tag, such as "see the
// <z-link>help center</z-link>": pass tag_marker as the tag's value
// to $t, then give the result to TaggedText, which draws each tagged
// part with render.
const tag_mark = "\u{1}";

export function tag_marker(chunks: string[]): string {
    return `${tag_mark}${chunks.join("")}${tag_mark}`;
}

export function TaggedText(props: {
    text: string;
    render: (chunk: string) => JSX.Element;
}): JSX.Element {
    return (
        <For each={props.text.split(tag_mark)} keyed={false}>
            {(part, index) => <>{index % 2 === 1 ? props.render(part()) : part()}</>}
        </For>
    );
}
