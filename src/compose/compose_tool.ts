// What the compose box's + menu offers to add to the message.

import type {JSX} from "@solidjs/web";
import type {Component} from "solid-js";

export type ComposeTool = {
    class: string;
    // Zulip's name for it, and a word that says the same under its icon.
    label: {defaultMessage: string};
    word: {defaultMessage: string};
    icon: Component<{class: string}>;
    // More about the tool, for its tooltip.
    note?: () => string;
    // Uses the tool from the message field, as well as from the menu.
    shortcut?: {keys: string[]; hint: string};
    // Whether the organization has the tool.
    is_offered?: () => boolean;
    // Whether the message as it is has no room for it, which the note
    // explains.
    is_disabled?: () => boolean;
    // The anchor is where a popover of the tool opens.
    use: (anchor: HTMLElement, options: {by_keyboard: boolean}) => void;
    // Closes the tool's popover, which leaves presses on its anchor to
    // the anchor.
    close?: () => void;
    // The popover or dialog that the tool opens, while it is open.
    view?: () => JSX.Element;
};
