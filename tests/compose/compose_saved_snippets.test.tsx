import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {
    create_saved_snippets_tool,
    sorted_saved_snippets,
} from "../../src/compose/compose_saved_snippets.tsx";
import type {AppActions, SavedSnippet} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {AddMenuWith, add_button, add_menu_item, use_tool} from "../fixtures/compose_tools.tsx";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

const welcome: SavedSnippet = {
    id: 3,
    title: "Welcome",
    content: "Welcome to the team!",
    date_created: 1_764_000_000,
};
const agenda: SavedSnippet = {
    id: 5,
    title: "agenda",
    content: "1. Updates\n2. Questions",
    date_created: 1_764_000_100,
};

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_popover_api();
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
        this.open = true;
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
        this.open = false;
    });
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    document.body.replaceChildren();
});

async function settle(): Promise<void> {
    for (let step = 0; step < 3; step += 1) {
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        flush();
    }
}

function mount(
    options: {
        snippets?: SavedSnippet[];
        disabled?: boolean;
        actions?: Partial<AppActions>;
    } = {},
): {inserted: string[]; focused: () => number; textarea: HTMLTextAreaElement} {
    const inserted: string[] = [];
    let focus_count = 0;
    const state = make_app_state({
        saved_snippets: Object.fromEntries(
            (options.snippets ?? [welcome, agenda]).map((snippet) => [snippet.id, snippet]),
        ),
    });
    let textarea: HTMLTextAreaElement | undefined;
    rendered = render_with_app(
        () => (
            <form>
                <textarea
                    ref={(element) => {
                        textarea = element;
                    }}
                    value="Draft message"
                />
                <AddMenuWith
                    disabled={options.disabled ?? false}
                    tools={() => [
                        create_saved_snippets_tool({
                            content: () => "Draft message",
                            insert_inline(syntax) {
                                inserted.push(syntax);
                            },
                            focus() {
                                focus_count += 1;
                            },
                        }),
                    ]}
                />
            </form>
        ),
        {state, ...(options.actions !== undefined && {actions: options.actions})},
    );
    return {inserted, focused: () => focus_count, textarea: textarea!};
}

function titles(): string[] {
    return [...document.querySelectorAll(".saved-snippet-item-title")].map(
        (title) => title.textContent ?? "",
    );
}

function row_button(id: number, selector: string): HTMLButtonElement {
    return document.querySelector<HTMLButtonElement>(
        `[data-saved-snippet-id="${CSS.escape(String(id))}"] ${selector}`,
    )!;
}

function dialog(): HTMLDialogElement | null {
    return document.querySelector("dialog.saved-snippet-dialog");
}

function type_into(element: HTMLInputElement | HTMLTextAreaElement, value: string): void {
    element.value = value;
    element.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

function press_key(target: Element, key: string): void {
    target.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true}));
    flush();
}

function submit_button(): HTMLButtonElement {
    return document.querySelector<HTMLButtonElement>(".saved-snippet-dialog .dialog-submit")!;
}

describe("sorted_saved_snippets", () => {
    it("sorts by title, ignoring case", () => {
        expect(sorted_saved_snippets({3: welcome, 5: agenda}).map(({id}) => id)).toEqual([5, 3]);
    });
});

describe("create_saved_snippets_tool", () => {
    it("lists the snippets by title and inserts the chosen one", async () => {
        const {inserted} = mount();
        const tile = add_menu_item("compose-saved-snippets-item")!;
        expect(tile.textContent).toBe("Snippet");
        expect(tile.dataset["tooltip"]).toBe("Add saved snippet");
        expect(tile.dataset["tooltipHotkey"]).toBe("Ctrl '");
        use_tool("compose-saved-snippets-item");
        expect(titles()).toEqual(["agenda", "Welcome"]);
        expect(document.querySelector(".saved-snippet-item-content")?.textContent).toBe(
            "1. Updates\n2. Questions",
        );
        // Opened with the mouse, the filter takes focus.
        await settle();
        expect(document.activeElement).toBe(document.querySelector(".saved-snippets-filter-input"));

        row_button(3, ".saved-snippet-item").click();
        flush();
        expect(inserted).toEqual(["Welcome to the team!"]);
        expect(document.querySelector(".saved-snippets-popover")).toBeNull();
    });

    it("filters by title", () => {
        mount();
        use_tool("compose-saved-snippets-item");
        type_into(document.querySelector<HTMLInputElement>(".saved-snippets-filter-input")!, "WEL");
        expect(titles()).toEqual(["Welcome"]);
        type_into(document.querySelector<HTMLInputElement>(".saved-snippets-filter-input")!, "zzz");
        expect(titles()).toEqual([]);
        expect(document.querySelector(".saved-snippets-empty")?.textContent).toBe(
            "No matching results",
        );
    });

    it("takes the first match with Enter in the filter, or creates a snippet", () => {
        const {inserted} = mount();
        const filter = (): HTMLInputElement =>
            document.querySelector<HTMLInputElement>(".saved-snippets-filter-input")!;
        use_tool("compose-saved-snippets-item");
        type_into(filter(), "wel");
        press_key(filter(), "Enter");
        expect(inserted).toEqual(["Welcome to the team!"]);
        expect(document.querySelector(".saved-snippets-popover")).toBeNull();

        use_tool("compose-saved-snippets-item");
        type_into(filter(), "zzz");
        press_key(filter(), "Enter");
        expect(inserted).toHaveLength(1);
        expect(dialog()?.textContent).toContain("Create a new saved snippet");
    });

    it("goes through the filter and the list with the arrow keys", () => {
        mount();
        use_tool("compose-saved-snippets-item");
        const filter = document.querySelector<HTMLInputElement>(".saved-snippets-filter-input")!;
        const create = document.querySelector(".saved-snippets-create");
        filter.focus();
        const stops = [];
        for (const key of ["ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown", "ArrowUp"]) {
            press_key(document.activeElement!, key);
            stops.push(document.activeElement);
        }
        expect(stops).toEqual([
            row_button(5, ".saved-snippet-item"),
            row_button(3, ".saved-snippet-item"),
            create,
            filter,
            create,
        ]);
    });

    it("marks the snippet that Enter inserts", () => {
        const {inserted} = mount();
        const marked = (): (string | undefined)[] =>
            [...document.querySelectorAll<HTMLElement>(".saved-snippet-row.current-option")].map(
                (row) => row.dataset["savedSnippetId"],
            );
        use_tool("compose-saved-snippets-item");
        const filter = document.querySelector<HTMLInputElement>(".saved-snippets-filter-input")!;
        filter.focus();
        flush();
        expect(marked()).toEqual(["5"]);
        type_into(filter, "wel");
        expect(marked()).toEqual(["3"]);
        type_into(filter, "");
        press_key(filter, "ArrowDown");
        press_key(document.activeElement!, "ArrowDown");
        expect(marked()).toEqual(["3"]);
        // Enter would edit it.
        row_button(3, ".saved-snippet-edit").focus();
        flush();
        expect(marked()).toEqual([]);
        filter.focus();
        press_key(filter, "Enter");
        expect(inserted).toEqual(["1. Updates\n2. Questions"]);
    });

    it("says when there are no snippets", () => {
        mount({snippets: []});
        use_tool("compose-saved-snippets-item");
        expect(document.querySelector(".saved-snippets-empty")?.textContent).toBe(
            "No saved snippets",
        );
    });

    it("updates live from the store", () => {
        mount();
        use_tool("compose-saved-snippets-item");
        rendered!.update((draft) => {
            draft.saved_snippets[7] = {...welcome, id: 7, title: "Bye"};
            Reflect.deleteProperty(draft.saved_snippets, 5);
        });
        expect(titles()).toEqual(["Bye", "Welcome"]);
    });

    it("opens with Ctrl+' from the message field, focusing the first snippet", async () => {
        const {textarea, focused} = mount();
        textarea.focus();
        textarea.dispatchEvent(
            new KeyboardEvent("keydown", {key: "'", ctrlKey: true, bubbles: true}),
        );
        flush();
        expect(document.querySelector(".saved-snippets-popover")).not.toBeNull();
        await settle();
        expect(document.activeElement).toBe(row_button(5, ".saved-snippet-item"));

        const escape = new KeyboardEvent("keydown", {key: "Escape", bubbles: true});
        row_button(5, ".saved-snippet-item").dispatchEvent(escape);
        flush();
        expect(focused()).toBe(1);
    });

    it("ignores Ctrl+' elsewhere and when disabled", () => {
        mount({disabled: true});
        expect(add_button().disabled).toBe(true);
        document.querySelector("textarea")!.focus();
        document
            .querySelector("textarea")!
            .dispatchEvent(new KeyboardEvent("keydown", {key: "'", ctrlKey: true, bubbles: true}));
        flush();
        expect(document.querySelector(".saved-snippets-popover")).toBeNull();
    });

    it("creates a snippet from the message being written", async () => {
        const {focused} = mount();
        use_tool("compose-saved-snippets-item");
        document.querySelector<HTMLButtonElement>(".saved-snippets-create")!.click();
        flush();
        expect(document.querySelector(".saved-snippets-popover")).toBeNull();
        expect(dialog()?.open).toBe(true);
        expect(dialog()?.textContent).toContain("Create a new saved snippet");
        const title = document.querySelector<HTMLInputElement>(".saved-snippet-title")!;
        const content = document.querySelector<HTMLTextAreaElement>(
            ".saved-snippet-content textarea",
        )!;
        expect(content.value).toBe("Draft message");
        expect(submit_button().disabled).toBe(true);
        type_into(title, "  Draft  ");
        expect(submit_button().disabled).toBe(false);
        type_into(content, "\n\t");
        expect(submit_button().disabled).toBe(true);
        type_into(content, " Hello ");
        submit_button().click();
        await settle();
        expect(rendered!.actions.calls).toContainEqual([
            "create_saved_snippet",
            {title: "Draft", content: "Hello"},
        ]);
        expect(dialog()).toBeNull();
        expect(focused()).toBe(1);
    });

    it("edits a snippet once it changes", async () => {
        mount();
        use_tool("compose-saved-snippets-item");
        row_button(3, ".saved-snippet-edit").click();
        flush();
        expect(dialog()?.textContent).toContain("Edit saved snippet");
        const title = document.querySelector<HTMLInputElement>(".saved-snippet-title")!;
        expect(title.value).toBe("Welcome");
        expect(submit_button().disabled).toBe(true);
        type_into(title, "Welcome!");
        submit_button().click();
        await settle();
        expect(rendered!.actions.calls).toContainEqual([
            "edit_saved_snippet",
            3,
            {title: "Welcome!", content: "Welcome to the team!"},
        ]);
        expect(dialog()).toBeNull();
    });

    it("deletes a snippet after confirming, and shows the server's error", async () => {
        const delete_saved_snippet = vi
            .fn<(id: number) => Promise<void>>()
            .mockRejectedValueOnce(
                new ApiError({
                    msg: "Saved snippet does not exist.",
                    code: "BAD_REQUEST",
                    http_status: 400,
                }),
            )
            .mockResolvedValueOnce();
        const {focused} = mount({actions: {delete_saved_snippet}});
        use_tool("compose-saved-snippets-item");
        row_button(5, ".saved-snippet-delete").click();
        flush();
        expect(dialog()?.textContent).toContain("Delete saved snippet?");
        expect(dialog()?.textContent).toContain("This action cannot be undone.");
        submit_button().click();
        await settle();
        expect(dialog()?.querySelector("[role=alert]")?.textContent).toBe(
            "Saved snippet does not exist.",
        );
        submit_button().click();
        await settle();
        expect(delete_saved_snippet.mock.calls).toEqual([[5], [5]]);
        expect(dialog()).toBeNull();
        expect(focused()).toBe(1);
    });

    it("closes a dialog on Cancel without a request", () => {
        mount();
        use_tool("compose-saved-snippets-item");
        row_button(5, ".saved-snippet-delete").click();
        flush();
        document.querySelector<HTMLButtonElement>(".saved-snippet-dialog .dialog-cancel")!.click();
        flush();
        expect(dialog()).toBeNull();
        expect(rendered!.actions.calls).toEqual([]);
    });
});
