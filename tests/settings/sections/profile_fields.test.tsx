import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ProfileFieldsSection} from "../../../src/settings/sections/profile_fields.tsx";
import type {AppState} from "../../../src/state/types.ts";
import {find_by_name} from "../../fixtures/accessible_name.ts";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_custom_profile_field} from "../../fixtures/custom_profile_field.ts";
import {make_user} from "../../fixtures/example_user.ts";
import {
    json_response,
    request_params,
    stub_fetch_routes,
    success_response,
} from "../../fixtures/fetch.ts";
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
    for (let i = 0; i < 3; i += 1) {
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        flush();
    }
}

const choices = JSON.stringify({"0": {text: "Vim", order: "1"}, "1": {text: "Emacs", order: "2"}});

function fields_state(fields: Partial<AppState> = {}): AppState {
    return make_app_state({
        current_user_id: 11,
        users: {
            8: make_user({
                user_id: 8,
                full_name: "King Hamlet",
                profile_data: {2: {value: "0", rendered_value: null}},
            }),
            11: make_user({
                user_id: 11,
                full_name: "Iago",
                role: 200,
                profile_data: {2: {value: "1", rendered_value: null}},
            }),
        },
        custom_profile_fields: [
            make_custom_profile_field({
                id: 1,
                type: 1,
                order: 1,
                name: "Phone",
                hint: "Work phone",
                display_in_profile_summary: true,
            }),
            make_custom_profile_field({
                id: 2,
                type: 3,
                order: 2,
                name: "Editor",
                field_data: choices,
            }),
            make_custom_profile_field({id: 3, type: 6, order: 3, name: "Mentor"}),
        ],
        settings_data: {
            custom_profile_field_types: {
                SHORT_TEXT: {id: 1, name: "Short text"},
                SELECT: {id: 3, name: "List of options"},
                USER: {id: 6, name: "Users"},
                EXTERNAL_ACCOUNT: {id: 7, name: "External account"},
                PRONOUNS: {id: 8, name: "Pronouns"},
            },
            realm_default_external_accounts: {
                github: {text: "GitHub", name: "GitHub username", hint: "", url_pattern: ""},
            },
        },
        ...fields,
    });
}

function row(container: HTMLElement, name: string): HTMLElement {
    return [...container.querySelectorAll<HTMLElement>(":scope tbody tr")].find((element) =>
        element.textContent.includes(name),
    )!;
}

function params(
    fetch_mock: ReturnType<typeof stub_fetch_routes>,
    index = 0,
): Record<string, string> {
    return request_params(fetch_mock.mock.calls[index]![1]);
}

describe("ProfileFieldsSection", () => {
    it("lists the fields with their types", () => {
        rendered = render_with_app(() => <ProfileFieldsSection />, {state: fields_state()});
        const container = rendered.container;
        expect(row(container, "Phone").textContent).toContain("Work phone");
        expect(row(container, "Editor").textContent).toContain("List of options");
        // A users field cannot be on the user card.
        expect(row(container, "Mentor").querySelectorAll("input[type=checkbox]")).toHaveLength(1);
    });

    it("shows members the fields without controls", () => {
        rendered = render_with_app(() => <ProfileFieldsSection />, {
            state: fields_state({current_user_id: 8}),
        });
        expect(rendered.container.textContent).not.toContain("Add a new profile field");
        expect(rendered.container.querySelector("input[type=checkbox]")).toBeNull();
        expect(rendered.container.querySelector("[aria-label^=Move]")).toBeNull();
    });

    it("limits the user card to two fields, and saves the toggles", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/realm/profile_fields/2": () => success_response({}),
            "/json/realm/profile_fields/1": () => success_response({}),
        });
        const state = fields_state();
        rendered = render_with_app(() => <ProfileFieldsSection />, {state});
        const card = find_by_name(row(rendered.container, "Editor"), "Display on user card Editor");
        expect(card).toHaveProperty("disabled", false);
        card.click();
        await settle();
        expect(params(fetch_mock)).toEqual({display_in_profile_summary: "true"});
        expect(rendered.container.querySelector("[role=status]")!.textContent).toBe("Saved");

        rendered.update((draft) => {
            draft.custom_profile_fields = draft.custom_profile_fields.map((field) =>
                field.id === 2 ? {...field, display_in_profile_summary: true} : field,
            );
        });
        const mentor_required = row(rendered.container, "Mentor").querySelector<HTMLInputElement>(
            "input[type=checkbox]",
        )!;
        expect(mentor_required.disabled).toBe(false);
        find_by_name(row(rendered.container, "Phone"), "Required Phone").click();
        await settle();
        expect(params(fetch_mock, 1)).toEqual({required: "true"});
    });

    it("reorders fields with the arrow keys", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/realm/profile_fields": () => success_response({}),
        });
        rendered = render_with_app(() => <ProfileFieldsSection />, {state: fields_state()});
        const handle = rendered.container.querySelector<HTMLButtonElement>(
            "[aria-label='Move Phone']",
        )!;
        handle.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true}));
        await settle();
        expect(params(fetch_mock)).toEqual({order: "[2,1,3]"});
        const labels = [...rendered.container.querySelectorAll(":scope tbody tr")].map(
            (element) => element.querySelector("td")!.textContent,
        );
        expect(labels).toEqual(["Editor", "Phone", "Mentor"]);
    });

    it("says what could not be saved, and why", async () => {
        const refuse = (): Response =>
            json_response(400, {result: "error", msg: "Nope", code: "BAD_REQUEST"});
        stub_fetch_routes({
            "/json/realm/profile_fields": refuse,
            "/json/realm/profile_fields/1": refuse,
        });
        rendered = render_with_app(() => <ProfileFieldsSection />, {state: fields_state()});
        const {container} = rendered;
        find_by_name(row(container, "Phone"), "Required Phone").click();
        await settle();
        const alert = (): string => container.querySelector("[role=alert]")!.textContent;
        expect(alert()).toBe("Could not change Phone: Nope");
        container
            .querySelector("[aria-label='Move Phone']")!
            .dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true}));
        await settle();
        expect(alert()).toBe("Could not change the order: Nope");
    });

    it("deletes a field after a confirmation", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/realm/profile_fields/2": () => success_response({}),
        });
        rendered = render_with_app(() => <ProfileFieldsSection />, {state: fields_state()});
        row(rendered.container, "Editor")
            .querySelector<HTMLButtonElement>("[aria-label=Delete]")!
            .click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.textContent).toContain(
            "This will delete the Editor profile field for 2 users.",
        );
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(fetch_mock).toHaveBeenCalledWith(
            "/json/realm/profile_fields/2",
            expect.objectContaining({method: "DELETE"}),
        );
        expect(rendered.container.querySelector("[role=status]")!.textContent).toBe("Saved");
    });

    it("adds a list of options", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/realm/profile_fields": () => success_response({id: 9}),
        });
        rendered = render_with_app(() => <ProfileFieldsSection />, {state: fields_state()});
        [...rendered.container.querySelectorAll("button")]
            .find((button) => button.textContent === "Add a new profile field")!
            .click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        const type = dialog.querySelector("select")!;
        type.value = "3";
        type.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
        const label = dialog.querySelector<HTMLInputElement>("input[type=text]")!;
        label.value = "Team";
        label.dispatchEvent(new Event("input", {bubbles: true}));
        const choice = (): HTMLInputElement =>
            [...dialog.querySelectorAll<HTMLInputElement>("input[aria-label=Choice]")].at(-1)!;
        const first_choice = choice();
        first_choice.value = "Zebra";
        first_choice.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        // Its field stays, to type on in.
        expect(first_choice.isConnected).toBe(true);
        choice().value = "Apple";
        choice().dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        expect(dialog.querySelectorAll("input[aria-label=Choice]")).toHaveLength(3);
        [...dialog.querySelectorAll("button")]
            .find((button) => button.textContent === "Alphabetize choices")!
            .click();
        flush();
        const texts = (): string[] =>
            [...dialog.querySelectorAll<HTMLInputElement>("input[aria-label=Choice]")].map(
                (input) => input.value,
            );
        expect(texts()).toEqual(["Apple", "Zebra", ""]);

        // The empty choice stays last.
        const handles = dialog.querySelectorAll("[aria-label='Move choice']");
        handles[0]!.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true}));
        flush();
        expect(texts()).toEqual(["Zebra", "Apple", ""]);
        handles[0]!.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true}));
        flush();
        expect(texts()).toEqual(["Zebra", "Apple", ""]);
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        const sent = params(fetch_mock);
        expect(sent).toMatchObject({name: "Team", hint: "", field_type: "3", required: "false"});
        expect(JSON.parse(sent["field_data"]!)).toEqual({
            "0": {text: "Zebra", order: "1"},
            "1": {text: "Apple", order: "2"},
        });
    });

    it("fills in a default external account and pronouns", async () => {
        rendered = render_with_app(() => <ProfileFieldsSection />, {state: fields_state()});
        [...rendered.container.querySelectorAll("button")]
            .find((button) => button.textContent === "Add a new profile field")!
            .click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        const type = dialog.querySelector("select")!;
        type.value = "8";
        type.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
        const label = (): HTMLInputElement =>
            dialog.querySelector<HTMLInputElement>("input[type=text]")!;
        expect(label().value).toBe("Pronouns");
        type.value = "7";
        type.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
        expect(label().value).toBe("");
        // The name depends on the type of account.
        expect(label().disabled).toBe(true);
        const subtype = dialog.querySelectorAll("select")[1]!;
        expect(subtype.selectedOptions[0]!.textContent).toBe("Select an account type");
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(dialog.querySelector("[role=alert]")!.textContent).toBe("Select an account type");
        subtype.value = "github";
        subtype.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
        expect(label().value).toBe("GitHub username");
        expect(label().disabled).toBe(true);
        subtype.value = "custom";
        subtype.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
        expect(label().value).toBe("");
        expect(label().disabled).toBe(false);
    });

    it("saves an edited field only once something changed", () => {
        const state = fields_state();
        state.custom_profile_fields = [
            make_custom_profile_field({id: 1, type: 1, order: 1, name: "Phone"}),
            make_custom_profile_field({
                id: 4,
                type: 7,
                order: 4,
                name: "GitHub username",
                field_data: JSON.stringify({subtype: "github"}),
            }),
        ];
        rendered = render_with_app(() => <ProfileFieldsSection />, {state});
        const edit = (name: string): HTMLDialogElement => {
            row(rendered!.container, name)
                .querySelector<HTMLButtonElement>("[aria-label=Edit]")!
                .click();
            flush();
            return rendered!.container.querySelector("dialog")!;
        };
        let dialog = edit("Phone");
        const submit = (): HTMLButtonElement =>
            dialog.querySelector<HTMLButtonElement>("button[type=submit]")!;
        const label = (): HTMLInputElement =>
            dialog.querySelector<HTMLInputElement>("input[type=text]")!;
        expect(submit().disabled).toBe(true);
        label().value = "Telephone";
        label().dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        expect(submit().disabled).toBe(false);
        dialog.querySelector<HTMLButtonElement>(".dialog-close")!.click();
        flush();

        // The organization cannot name a default account.
        dialog = edit("GitHub username");
        expect(label().disabled).toBe(true);
    });

    it("asks before deleting options of an edited field", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/realm/profile_fields/2": () => success_response({}),
        });
        rendered = render_with_app(() => <ProfileFieldsSection />, {state: fields_state()});
        row(rendered.container, "Editor")
            .querySelector<HTMLButtonElement>("[aria-label=Edit]")!
            .click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        const choice_inputs = dialog.querySelectorAll<HTMLInputElement>("input[aria-label=Choice]");
        // Existing choices are locked until their edit button is pressed.
        expect(choice_inputs[0]!.disabled).toBe(true);
        dialog
            .querySelector<HTMLButtonElement>(":scope .profile-field-choice [aria-label=Delete]")!
            .click();
        flush();
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        const dialogs = rendered.container.querySelectorAll("dialog");
        expect(dialogs).toHaveLength(2);
        const confirm = dialogs[1]!;
        expect(confirm.textContent).toContain("Delete this option?");
        expect(confirm.textContent).toContain("for 1 user.");
        expect(confirm.textContent).toContain("Vim");
        expect(fetch_mock).not.toHaveBeenCalled();
        confirm.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(JSON.parse(params(fetch_mock)["field_data"]!)).toEqual({
            "1": {text: "Emacs", order: "1"},
        });
        expect(rendered.container.querySelector("dialog")).toBeNull();
    });
});
