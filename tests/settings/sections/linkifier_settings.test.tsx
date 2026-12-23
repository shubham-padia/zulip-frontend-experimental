import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {LinkifierSettings} from "../../../src/settings/sections/linkifier_settings.tsx";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_user} from "../../fixtures/example_user.ts";
import {json_response, stub_fetch_routes, success_response} from "../../fixtures/fetch.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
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
    vi.unstubAllGlobals();
});

async function settle(): Promise<void> {
    for (let step = 0; step < 3; step += 1) {
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        flush();
    }
}

const linkifiers = [
    {
        id: 1,
        pattern: "#(?P<id>[0-9]+)",
        url_template: "https://github.com/zulip/zulip/issues/{id}",
        example_input: "#2468",
        reverse_template: "#{id}",
        alternative_url_templates: ["https://github.com/zulip/zulip/pull/{id}"],
    },
    {
        id: 2,
        pattern: "RT(?P<id>[0-9]+)",
        url_template: "https://rt.example.com/{id}",
        example_input: null,
        reverse_template: null,
        alternative_url_templates: [],
    },
];

function linkifier_state(role = 200, zulip_feature_level = 527): ReturnType<typeof make_app_state> {
    const state = make_app_state({
        users: {11: make_user({user_id: 11, full_name: "Iago", role})},
        settings_data: {realm_linkifiers: linkifiers},
    });
    state.realm.zulip_feature_level = zulip_feature_level;
    return state;
}

function params_of(init: RequestInit | undefined): URLSearchParams {
    const body = init?.body;
    return body instanceof URLSearchParams ? body : new URLSearchParams();
}

function button_with_text(container: ParentNode, text: string): HTMLButtonElement {
    return [...container.querySelectorAll<HTMLButtonElement>("button")].find(
        (button) => button.textContent === text,
    )!;
}

function type_into(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

// jsdom has no DragEvent, so give a plain event the parts a drag uses.
function drag_start(): Event {
    const event = new Event("dragstart", {bubbles: true});
    const data_transfer = {effectAllowed: "none", setData: vi.fn(), setDragImage: vi.fn()};
    Object.defineProperty(event, "dataTransfer", {value: data_transfer});
    return event;
}

describe("LinkifierSettings", () => {
    it("lists the linkifiers in order, with their examples linked", () => {
        rendered = render_with_app(() => <LinkifierSettings />, {state: linkifier_state()});
        const {container} = rendered;
        const rows = [...container.querySelectorAll("tr[data-linkifier-id]")];
        expect(rows.map((row) => row.getAttribute("data-linkifier-id"))).toEqual(["1", "2"]);
        const link = rows[0]!.querySelector<HTMLAnchorElement>(".linkifier-example-link")!;
        expect(link.textContent).toBe("#2468");
        expect(link.href).toBe("https://github.com/zulip/zulip/issues/2468");
        const checkboxes = container.querySelectorAll<HTMLInputElement>(
            ":scope tr .settings-checkbox-input",
        );
        expect([...checkboxes].map((box) => box.checked)).toEqual([true, false]);
        expect(container.querySelectorAll(".row-move-handle")).toHaveLength(2);
        const headers = [...container.querySelectorAll("th")];
        expect(headers.map((header) => header.textContent)).toEqual([
            "Example",
            "Pattern",
            "URL template",
            "Convert",
            "Actions",
        ]);
        expect(headers[3]!.querySelector("svg")).not.toBeNull();

        const filter = container.querySelector<HTMLInputElement>(".settings-filter-input")!;
        type_into(filter, "rt.example");
        expect(container.querySelectorAll("tr[data-linkifier-id]")).toHaveLength(1);
        // Rows move only while the whole list shows.
        expect(container.querySelector(".row-move-handle")).toBeNull();
        type_into(filter, "nothing");
        expect(container.textContent).toContain("No linkifiers match your current filter.");
    });

    it("shows the examples' column title only to screen readers without examples", () => {
        const state = linkifier_state();
        rendered = render_with_app(() => <LinkifierSettings />, {state});
        const header = (): Element => rendered!.container.querySelector("th")!;
        expect(header().classList).toContain("linkifier-example-column");
        rendered.update((draft) => {
            draft.settings_data["realm_linkifiers"] = [
                {id: 1, pattern: "#(?P<id>[0-9]+)", url_template: "https://a.example/b/{id}"},
            ];
        });
        expect(header().querySelector(".visually-hidden")!.textContent).toBe("Example");
        // The template wraps after its slashes.
        expect(rendered.container.querySelectorAll(":scope .linkifier-url wbr")).toHaveLength(3);
    });

    it("updates live from realm_linkifiers events", () => {
        rendered = render_with_app(() => <LinkifierSettings />, {state: linkifier_state()});
        rendered.update((draft) => {
            draft.settings_data["realm_linkifiers"] = [];
        });
        expect(rendered.container.textContent).toContain("No linkifiers configured.");
    });

    it("keeps the focus on a linkifier's handle when the list changes", () => {
        rendered = render_with_app(() => <LinkifierSettings />, {state: linkifier_state()});
        const handle = rendered.container.querySelector<HTMLElement>(".row-move-handle")!;
        handle.focus();
        rendered.update((draft) => {
            const linkifiers = draft.settings_data["realm_linkifiers"];
            if (Array.isArray(linkifiers)) {
                draft.settings_data["realm_linkifiers"] = linkifiers.slice(0, 1);
            }
        });
        expect(rendered.container.querySelectorAll("tr[data-linkifier-id]")).toHaveLength(1);
        expect(document.activeElement).toBe(handle);
    });

    it("keeps the focus on a handle that moves its linkifier twice", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/realm/linkifiers": () => success_response({}),
        });
        rendered = render_with_app(() => <LinkifierSettings />, {state: linkifier_state()});
        const handle = [...rendered.container.querySelectorAll<HTMLElement>(".row-move-handle")].at(
            -1,
        )!;
        for (const key of ["ArrowUp", "ArrowDown"]) {
            handle.focus();
            handle.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true}));
            await vi.waitFor(() => {
                expect(fetch_mock).toHaveBeenCalled();
            });
            rendered.update((draft) => {
                const linkifiers = draft.settings_data["realm_linkifiers"];
                if (Array.isArray(linkifiers)) {
                    draft.settings_data["realm_linkifiers"] = linkifiers.toReversed();
                }
            });
            expect(document.activeElement).toBe(handle);
        }
    });

    it("is read-only for members, and hides newer columns from older servers", () => {
        rendered = render_with_app(() => <LinkifierSettings />, {state: linkifier_state(400)});
        expect(rendered.container.querySelector(".settings-banner")?.textContent).toBe(
            "Only organization administrators can edit these settings.",
        );
        expect(rendered.container.textContent).not.toContain("Add linkifier");
        expect(rendered.container.querySelector(".settings-icon-button")).toBeNull();
        expect(rendered.container.querySelector(".row-move-handle")).toBeNull();
        rendered.dispose();

        rendered = render_with_app(() => <LinkifierSettings />, {
            state: linkifier_state(200, 400),
        });
        const headers = [...rendered.container.querySelectorAll("th")].map(
            (header) => header.textContent,
        );
        expect(headers).toEqual(["Pattern", "URL template", "Actions"]);
        expect(rendered.container.querySelectorAll(".row-move-handle")).toHaveLength(2);
    });

    it("shows members no column for examples when no linkifier has one", () => {
        const state = linkifier_state(400);
        state.settings_data["realm_linkifiers"] = [
            {id: 1, pattern: "#(?P<id>[0-9]+)", url_template: "https://a.example/b/{id}"},
        ];
        rendered = render_with_app(() => <LinkifierSettings />, {state});
        expect(rendered.container.querySelector(".linkifier-example-column")).toBeNull();
        expect(rendered.container.querySelector(".linkifier-example-cell")).toBeNull();
        expect(rendered.container.querySelectorAll("th")).toHaveLength(
            rendered.container.querySelectorAll(":scope tbody td").length,
        );
    });

    it("adds a linkifier, sending only what the server supports", async () => {
        const routes = stub_fetch_routes({
            "/json/realm/filters": () => success_response({id: 3}),
        });
        rendered = render_with_app(() => <LinkifierSettings />, {
            state: linkifier_state(200, 471),
        });
        button_with_text(rendered.container, "Add linkifier").click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.textContent).toContain("Add a new linkifier");
        const inputs = [...dialog.querySelectorAll<HTMLInputElement>("input")];
        // Example, pattern, URL template and reverse template; no
        // alternative templates before feature level 478.
        expect(inputs).toHaveLength(4);
        // As in the web app, the user starts with the pattern.
        await settle();
        expect(document.activeElement).toBe(inputs[1]);
        type_into(inputs[1]!, " #(?P<id>[0-9]+) ");
        type_into(inputs[2]!, "https://x/{id}");
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        const params = params_of(routes.mock.calls[0]?.[1]);
        expect(routes.mock.calls[0]?.[1]?.method).toBe("POST");
        expect(params.get("pattern")).toBe("#(?P<id>[0-9]+)");
        expect(params.get("url_template")).toBe("https://x/{id}");
        expect(params.get("example_input")).toBe("");
        expect(params.has("alternative_url_templates")).toBe(false);
        expect(rendered.container.querySelector("dialog")).toBeNull();
        expect(rendered.container.textContent).toContain("Custom linkifier added!");
    });

    it("shows what is wrong with each field below it", async () => {
        const errors: Record<string, string[]> = {
            pattern: ["Bad regular expression: missing ): (", "Second problem"],
            alternative_url_templates: ["Invalid URL template."],
        };
        stub_fetch_routes({
            "/json/realm/filters": () =>
                json_response(400, {
                    result: "error",
                    msg: "Bad regular expression: missing ): (",
                    code: "BAD_REQUEST",
                    errors,
                }),
        });
        rendered = render_with_app(() => <LinkifierSettings />, {state: linkifier_state()});
        button_with_text(rendered.container, "Add linkifier").click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        const alerts = (): (string | null)[] =>
            [...dialog.querySelectorAll("[role=alert]")].map((element) => element.textContent);
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(alerts()).toEqual(["Bad regular expression: missing ): (", "Invalid URL template."]);

        errors["__all__"] = ["Linkifier pattern already exists."];
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(alerts().at(-1)).toBe("Linkifier pattern already exists.");
    });

    it("edits a linkifier, with its alternative URL templates, and shows errors", async () => {
        let fail = true;
        const routes = stub_fetch_routes({
            "/json/realm/filters/1": () =>
                fail
                    ? json_response(400, {
                          result: "error",
                          msg: "Invalid URL template.",
                          code: "BAD_REQUEST",
                      })
                    : success_response({}),
        });
        rendered = render_with_app(() => <LinkifierSettings />, {state: linkifier_state()});
        rendered.container
            .querySelector<HTMLButtonElement>(
                ":scope tr[data-linkifier-id='1'] .org-list-edit-button",
            )!
            .click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.textContent).toContain("Edit linkifier");
        const alternatives = (): HTMLInputElement[] => [
            ...dialog.querySelectorAll<HTMLInputElement>(
                ":scope .linkifier-alternative-template-row input",
            ),
        ];
        // One row per template, and an empty one to type a new one in.
        expect(alternatives().map((input) => input.value)).toEqual([
            "https://github.com/zulip/zulip/pull/{id}",
            "",
        ]);
        type_into(alternatives()[1]!, "https://x/{id}");
        expect(alternatives()).toHaveLength(3);
        dialog
            .querySelector<HTMLButtonElement>(":scope .linkifier-alternative-template-row button")!
            .click();
        flush();
        expect(alternatives().map((input) => input.value)).toEqual(["https://x/{id}", ""]);

        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(dialog.querySelector("[role=alert]")!.textContent).toBe("Invalid URL template.");
        fail = false;
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        const params = params_of(routes.mock.calls[1]?.[1]);
        expect(routes.mock.calls[1]?.[1]?.method).toBe("PATCH");
        expect(JSON.parse(params.get("alternative_url_templates")!)).toEqual(["https://x/{id}"]);
        expect(params.get("reverse_template")).toBe("#{id}");
        expect(rendered.container.querySelector("dialog")).toBeNull();
    });

    it("deletes a linkifier after confirming", async () => {
        const routes = stub_fetch_routes({
            "/json/realm/filters/2": () => success_response({}),
        });
        rendered = render_with_app(() => <LinkifierSettings />, {state: linkifier_state()});
        rendered.container
            .querySelector<HTMLButtonElement>(
                ":scope tr[data-linkifier-id='2'] .settings-icon-button-danger",
            )!
            .click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.textContent).toContain("Delete linkifier?");
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(routes.mock.calls[0]?.[1]?.method).toBe("DELETE");
    });

    it("reorders linkifiers by keyboard and by dragging", async () => {
        const routes = stub_fetch_routes({
            "/json/realm/linkifiers": () => success_response({}),
        });
        rendered = render_with_app(() => <LinkifierSettings />, {state: linkifier_state()});
        const {container} = rendered;
        const handles = container.querySelectorAll<HTMLButtonElement>(".row-move-handle");
        handles[0]!.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true}));
        handles[0]!.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowUp", bubbles: true}));
        handles[0]!.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}));
        await settle();
        expect(routes.mock.calls).toHaveLength(1);
        expect(
            JSON.parse(params_of(routes.mock.calls[0]?.[1]).get("ordered_linkifier_ids")!),
        ).toEqual([2, 1]);
        expect(container.textContent).toContain("Saved");

        // Drag the second row above the first.
        const rows = container.querySelectorAll<HTMLTableRowElement>("tr[data-linkifier-id]");
        handles[1]!.dispatchEvent(drag_start());
        flush();
        rows[0]!.getBoundingClientRect = () => new DOMRect(0, 0, 100, 40);
        const over = new MouseEvent("dragover", {bubbles: true, cancelable: true, clientY: 5});
        rows[0]!.dispatchEvent(over);
        flush();
        expect(over.defaultPrevented).toBe(true);
        expect(
            [...container.querySelectorAll("tr[data-linkifier-id]")].map((row) =>
                row.getAttribute("data-linkifier-id"),
            ),
        ).toEqual(["2", "1"]);
        rows[0]!.dispatchEvent(new MouseEvent("drop", {bubbles: true, cancelable: true}));
        await settle();
        expect(
            JSON.parse(params_of(routes.mock.calls[1]?.[1]).get("ordered_linkifier_ids")!),
        ).toEqual([2, 1]);

        // Rows ignore other drags, and a row over itself stays.
        const stray = new MouseEvent("dragover", {bubbles: true, cancelable: true});
        rows[0]!.dispatchEvent(stray);
        expect(stray.defaultPrevented).toBe(false);
        handles[0]!.dispatchEvent(drag_start());
        flush();
        const own_row = handles[0]!.closest("tr")!;
        own_row.dispatchEvent(new MouseEvent("dragover", {bubbles: true, cancelable: true}));
        flush();

        // A drag that ends outside the list changes nothing.
        handles[0]!.dispatchEvent(new Event("dragend", {bubbles: true}));
        await settle();
        expect(routes.mock.calls).toHaveLength(2);
        expect(container.querySelector(".settings-table-row-dragged")).toBeNull();
    });
});
