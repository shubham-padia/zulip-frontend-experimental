// The line above a list of cards, such as drafts, that says how to
// open one.

import "./card_list_hint.css";

import type {JSX} from "@solidjs/web";

import {KeyboardKey} from "../controls/keyboard_key.tsx";
import {is_touch_screen} from "../layout/media_query.ts";
import {$t_jsx} from "../t_jsx.tsx";

export function CardListHint(props: {
    // With an empty <z-shortcut> where the key goes, as Zulip's texts.
    text: {defaultMessage: string};
    // For a finger, which neither clicks nor presses a key.
    touch_text: string;
    children?: JSX.Element;
}): JSX.Element {
    return (
        <p class="card-list-hint">
            <bdi>
                {is_touch_screen()
                    ? props.touch_text
                    : $t_jsx(props.text, {
                          "z-shortcut": () => <KeyboardKey>Enter</KeyboardKey>,
                      })}
            </bdi>
            {props.children}
        </p>
    );
}
