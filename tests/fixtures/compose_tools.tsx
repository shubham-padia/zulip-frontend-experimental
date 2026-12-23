// The + menu of a compose box or an edit form, for tests of what it
// offers.

import type {JSX} from "@solidjs/web";
import {flush, untrack} from "solid-js";

import {ComposeAddMenu} from "../../src/compose/compose_add_menu.tsx";
import type {ComposeTool} from "../../src/compose/compose_tool.ts";

export function AddMenuWith(props: {tools: () => ComposeTool[]; disabled?: boolean}): JSX.Element {
    return (
        <ComposeAddMenu
            tools={untrack(() => props.tools)()}
            disabled={untrack(() => props.disabled) ?? false}
        />
    );
}

export function add_button(root: ParentNode = document): HTMLButtonElement {
    return root.querySelector<HTMLButtonElement>(".compose-add-button")!;
}

// Opens the menu if it is closed, and gives the item of a tool, if it
// has one.
export function add_menu_item(
    class_name: string,
    root: ParentNode = document,
): HTMLButtonElement | null {
    if (document.querySelector(".compose-add-menu") === null) {
        add_button(root).click();
        flush();
    }
    return document.querySelector<HTMLButtonElement>(`.compose-add-menu .${class_name}`);
}

export function close_add_menu(): void {
    document
        .querySelector(".compose-add-menu")
        ?.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}));
    flush();
}

export function use_tool(class_name: string, root: ParentNode = document): void {
    add_menu_item(class_name, root)!.click();
    flush();
}
