import {For, Show, createSignal} from "solid-js";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {SettingsDialog} from "../../src/settings/controls/settings_dialog.tsx";
import {
    SettingsAddButton,
    SettingsListHeader,
} from "../../src/settings/controls/settings_list_header.tsx";
import {SettingsFilterInput} from "../../src/settings/settings_controls.tsx";
import {SettingsTable} from "../../src/settings/settings_table.tsx";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";
import {click, settle, stub_dialogs} from "../fixtures/settings_section.ts";

let rendered: RenderedApp | undefined;

beforeEach(stub_dialogs);

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

// Rows with two buttons, of which the last removes the row, at once or
// after a question. A row in capitals has nothing to press.
function render_list(options: {can_add?: boolean; has_header?: boolean} = {}): {
    remove: (word: string) => void;
    button: (name: string) => HTMLButtonElement;
    focused: () => string | null | undefined;
} {
    const [words, set_words] = createSignal(["a", "b", "NONE", "c"]);
    const [asking, set_asking] = createSignal<string | undefined>(undefined);
    const [edited, set_edited] = createSignal<string | undefined>(undefined);
    const remove = (word: string): void => {
        set_words((all) => all.filter((other) => other !== word));
    };
    rendered = render_with_app(() => (
        <div>
            <Show when={options.has_header !== false}>
                <SettingsListHeader title={undefined}>
                    <SettingsFilterInput value="" on_input={() => undefined} />
                    <Show when={options.can_add === true}>
                        <SettingsAddButton text="Add" on_click={() => undefined} />
                    </Show>
                </SettingsListHeader>
            </Show>
            <SettingsTable label="Words" columns={[]} has_rows={words().length > 0}>
                <For each={words()}>
                    {(word) => (
                        <tr class="settings-table-row">
                            <td>
                                <Show when={word !== "NONE"} fallback={word}>
                                    <Show
                                        when={edited() !== word}
                                        fallback={<button type="button">done {word}</button>}
                                    >
                                        <button
                                            type="button"
                                            onClick={() => {
                                                set_edited(word);
                                            }}
                                        >
                                            edit {word}
                                        </button>
                                    </Show>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            set_asking(word);
                                        }}
                                    >
                                        remove {word}
                                    </button>
                                </Show>
                            </td>
                        </tr>
                    )}
                </For>
            </SettingsTable>
            <Show when={asking()}>
                {(word) => (
                    <SettingsDialog
                        title="Remove?"
                        submit_label="Delete"
                        on_submit={async () => {
                            remove(word());
                            await settle();
                        }}
                        on_close={() => {
                            set_asking(undefined);
                        }}
                    >
                        {word()}
                    </SettingsDialog>
                )}
            </Show>
        </div>
    ));
    const {container} = rendered;
    return {
        remove,
        button: (name) =>
            [...container.querySelectorAll("button")].find(
                ({textContent}) => textContent === name,
            )!,
        focused: () =>
            document.activeElement?.getAttribute("aria-label") ??
            document.activeElement?.textContent,
    };
}

describe("keep_focus_in_rows", () => {
    it("moves the focus to the next row, else to the one before", async () => {
        const {button, remove, focused} = render_list();
        button("remove a").focus();
        remove("a");
        await settle();
        expect(focused()).toBe("remove b");
        // Rows with nothing to press are passed over.
        button("remove c").focus();
        remove("c");
        await settle();
        expect(focused()).toBe("remove b");
    });

    it("moves the focus to what is above the table after the last row", async () => {
        for (const [can_add, expected] of [
            [true, "Add"],
            [false, "Filter"],
        ] as const) {
            const {button, remove, focused} = render_list({can_add});
            for (const word of ["a", "b", "NONE"]) {
                remove(word);
            }
            await settle();
            button("remove c").focus();
            remove("c");
            await settle();
            expect(focused()).toBe(expected);
            rendered!.dispose();
        }
    });

    it("leaves the focus alone where nothing can take it", async () => {
        const {button, remove} = render_list({has_header: false});
        for (const word of ["a", "b", "NONE"]) {
            remove(word);
        }
        await settle();
        button("remove c").focus();
        remove("c");
        await settle();
        expect(document.activeElement).toBe(document.body);
    });

    it("waits for the dialog that asks first", async () => {
        const {button, focused} = render_list();
        button("remove a").focus();
        click(button("remove a"));
        expect(focused()).toBe("Delete");
        click(button("Delete"));
        await settle();
        await settle();
        await settle();
        expect(rendered!.container.querySelector("dialog")).toBeNull();
        expect(focused()).toBe("remove b");
    });

    it("does not count what is in the row's open menu", async () => {
        const {button, remove, focused} = render_list();
        const menu = document.createElement("div");
        menu.className = "popover-menu";
        menu.append(document.createElement("button"));
        button("edit a").after(menu);
        button("edit a").focus();
        remove("a");
        await settle();
        expect(focused()).toBe("edit b");
    });

    it("stays in a row that lost only the button", async () => {
        const {button, focused} = render_list();
        button("edit a").focus();
        click(button("edit a"));
        await settle();
        expect(focused()).toBe("done a");
    });

    it("does not take the focus from where the user went", async () => {
        const {button, remove, focused} = render_list({can_add: true});
        button("remove a").focus();
        button("Add").focus();
        remove("a");
        await settle();
        expect(focused()).toBe("Add");
        // A click on nothing leaves the row too.
        button("remove b").focus();
        button("remove b").blur();
        await settle();
        remove("b");
        await settle();
        expect(document.activeElement).toBe(document.body);
    });
});
