// The line above a list of cards, such as drafts, that says how to
// open one.

import "./card_list_hint.css";

import type {JSX} from "@solidjs/web";

import {$t_jsx} from "../t_jsx.tsx";

export function CardListHint(props: {
    // With an empty <z-shortcut> where the key goes, as Zulip's texts.
    text: {defaultMessage: string};
    children?: JSX.Element;
}): JSX.Element {
    return (
        <p class="card-list-hint">
            {$t_jsx(props.text, {
                "z-shortcut": () => <kbd class="card-list-hint-key">Enter</kbd>,
            })}
            {props.children}
        </p>
    );
}
