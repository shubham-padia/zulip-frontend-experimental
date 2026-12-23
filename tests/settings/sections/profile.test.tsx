import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ProfileSection} from "../../../src/settings/sections/profile.tsx";
import type {CustomProfileField, User} from "../../../src/state/types.ts";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_custom_profile_field} from "../../fixtures/custom_profile_field.ts";
import {stub_fetch_routes, success_response} from "../../fixtures/fetch.ts";
import {stub_popover_api} from "../../fixtures/popover.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";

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
    vi.unstubAllGlobals();
    rendered?.dispose();
    rendered = undefined;
});

async function settle(): Promise<void> {
    for (let i = 0; i < 3; i += 1) {
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        flush();
    }
}

const fields = [
    {id: 1, name: "Phone number", type: 1, hint: "", field_data: "", order: 1},
    {id: 2, name: "Biography", type: 2, hint: "What are you known for?", field_data: "", order: 2},
    {
        id: 4,
        name: "Favorite editor",
        type: 3,
        hint: "",
        field_data: '{"0":{"text":"Vim","order":"1"},"1":{"text":"Emacs","order":"2"}}',
        order: 3,
    },
    {id: 5, name: "Birthday", type: 4, hint: "", field_data: "", order: 4},
    {id: 6, name: "Website", type: 5, hint: "", field_data: "", order: 5},
    {id: 7, name: "Mentor", type: 6, hint: "", field_data: "", order: 6},
    {id: 8, name: "GitHub", type: 7, hint: "", field_data: '{"subtype":"github"}', order: 7},
    {id: 9, name: "Pronouns", type: 8, hint: "", field_data: "", order: 8},
].map((field) => make_custom_profile_field(field));

function render_profile(
    options: {
        role?: number;
        settings?: Record<string, unknown>;
        custom_profile_fields?: CustomProfileField[];
        profile_data?: User["profile_data"];
    } = {},
): RenderedApp {
    const state = make_app_state({
        custom_profile_fields: options.custom_profile_fields ?? fields,
        settings_data: {
            user_id: 11,
            avatar_source: "U",
            avatar_url_medium: "/user_avatars/iago-medium.png",
            max_avatar_file_size_mib: 5,
            user_settings: {timezone: "Asia/Kolkata", web_suggest_update_timezone: true},
            ...options.settings,
        },
    });
    const me = state.users[11]!;
    me.role = options.role ?? 200;
    me.date_joined = "2026-11-30T15:52+00:00";
    me.profile_data = options.profile_data ?? {
        1: {value: "+1 555 0100", rendered_value: null},
        4: {value: "1", rendered_value: null},
        5: {value: "1900-01-01", rendered_value: null},
        7: {value: "[8]", rendered_value: null},
    };
    rendered = render_with_app(() => <ProfileSection />, {state});
    return rendered;
}

function field_control(container: HTMLElement, name: string): HTMLElement {
    const field = [...container.querySelectorAll(".settings-field")].find(
        (element) => element.querySelector(".settings-field-label")?.textContent === name,
    );
    return field!.querySelector<HTMLElement>("input, select, textarea, button")!;
}

function change(element: HTMLElement, value: string): void {
    if (
        element instanceof HTMLInputElement ||
        element instanceof HTMLSelectElement ||
        element instanceof HTMLTextAreaElement
    ) {
        element.value = value;
    }
    element.dispatchEvent(new Event("change", {bubbles: true}));
}

function form_body(init: RequestInit | undefined): Record<string, string> {
    const body = init?.body;
    return Object.fromEntries(
        body instanceof URLSearchParams
            ? body
            : new URLSearchParams(typeof body === "string" ? body : ""),
    );
}

describe("ProfileSection", () => {
    it("shows the user's name, time zone, fields, role and join date", () => {
        const {container} = render_profile();
        expect(field_control(container, "Name")).toHaveProperty("value", "Iago");
        expect(field_control(container, "Time zone").textContent).toMatch(
            /^Asia\/Kolkata \(UTC\+05:30\)$/,
        );
        expect(field_control(container, "Phone number")).toHaveProperty("value", "+1 555 0100");
        expect(field_control(container, "Favorite editor")).toHaveProperty("value", "1");
        expect(field_control(container, "Birthday")).toHaveProperty("value", "1900-01-01");
        expect(container.querySelector(".pill-name")?.textContent).toBe("King Hamlet");
        expect(container.querySelector(".settings-field-description")?.textContent).toBe(
            "How your account is displayed in Zulip.",
        );
        expect(container.querySelector(".profile-details")?.textContent).toMatch(
            /Role:Administrator.*Joined:.*2026/,
        );
        expect(container.querySelector<HTMLImageElement>(".image-upload-image")?.src).toMatch(
            /iago-medium\.png$/,
        );
        expect(container.querySelector(".image-upload-delete")).not.toBeNull();
    });

    it("saves the name and other settings at once", async () => {
        const fetch_mock = stub_fetch_routes({"/json/settings": () => success_response({})});
        const {container} = render_profile();
        change(field_control(container, "Name"), "Iago the Great");
        await settle();
        expect(form_body(fetch_mock.mock.calls[0]![1])).toEqual({full_name: "Iago the Great"});
        const status = container.querySelector(".settings-save-status")!;
        expect(status.textContent).toBe("Saved");
        await vi.waitFor(
            () => {
                flush();
                expect(status.textContent).toBe("");
            },
            {timeout: 3000},
        );

        container.querySelector<HTMLInputElement>(":scope .profile-time-zone-offer input")!.click();
        await settle();
        expect(form_body(fetch_mock.mock.calls[1]![1])).toEqual({
            web_suggest_update_timezone: "false",
        });
    });

    it("shows the server's error", async () => {
        stub_fetch_routes({
            "/json/settings": () =>
                Response.json(
                    {result: "error", msg: "Name too long!", code: "BAD_REQUEST"},
                    {status: 400},
                ),
        });
        const {container} = render_profile();
        change(field_control(container, "Name"), "x");
        await settle();
        expect(container.querySelector(".settings-save-status")?.textContent).toBe(
            "Name too long!",
        );
    });

    it("picks a time zone from the searchable list", async () => {
        const fetch_mock = stub_fetch_routes({"/json/settings": () => success_response({})});
        const {container} = render_profile();
        const time_zone = field_control(container, "Time zone");
        const search = (): HTMLInputElement =>
            container.querySelector<HTMLInputElement>(".settings-dropdown-search")!;
        const type = (text: string): void => {
            search().value = text;
            search().dispatchEvent(new Event("input", {bubbles: true}));
            flush();
        };
        const key = (name: string): void => {
            search().dispatchEvent(
                new KeyboardEvent("keydown", {key: name, bubbles: true, cancelable: true}),
            );
            flush();
        };
        time_zone.click();
        flush();
        expect(search().placeholder).toBe("Your time zone");
        type("paris");
        const names = (): string[] =>
            [...container.querySelectorAll(".settings-dropdown-option")].map(
                (option) => option.textContent,
            );
        expect(names()).toEqual([expect.stringMatching(/^Europe\/Paris \(UTC/)]);
        key("Enter");
        await settle();
        expect(form_body(fetch_mock.mock.calls[0]![1])).toEqual({timezone: "Europe/Paris"});
        expect(time_zone.getAttribute("aria-expanded")).toBe("false");

        time_zone.click();
        flush();
        type("new york");
        expect(names()).toEqual([expect.stringMatching(/^America\/New_York \(UTC/)]);
        type("nowhere at all");
        expect(container.querySelector(".settings-dropdown-empty")?.textContent).toBe(
            "No matching results",
        );
        key("Escape");
        expect(time_zone.getAttribute("aria-expanded")).toBe("false");
    });

    it("shows a custom field's error beside it", async () => {
        stub_fetch_routes({
            "/json/users/me/profile_data": () =>
                Response.json(
                    {result: "error", msg: "Phone number is too long", code: "BAD_REQUEST"},
                    {status: 400},
                ),
        });
        const {container} = render_profile();
        const input = field_control(container, "Phone number");
        change(input, "+1 555 0199");
        await settle();
        expect(
            input.closest(".settings-field")!.querySelector(".settings-save-status")!.textContent,
        ).toBe("Phone number is too long");
        expect(
            [...container.querySelectorAll(".settings-save-status")].filter(
                (status) => status.textContent !== "",
            ),
        ).toHaveLength(1);
    });

    it("sets and clears custom profile fields", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/users/me/profile_data": () => success_response({}),
        });
        const {container} = render_profile();
        change(field_control(container, "Phone number"), "+1 555 0199");
        await settle();
        change(field_control(container, "Favorite editor"), "");
        await settle();
        container.querySelector<HTMLButtonElement>(".profile-date-clear")!.click();
        await settle();
        container.querySelector<HTMLButtonElement>(".pill-remove")!.click();
        await settle();
        const calls = fetch_mock.mock.calls.map(([input, init]) => [
            init?.method,
            init?.method === "DELETE"
                ? new URL(
                      input instanceof Request ? input.url : input.toString(),
                      "http://localhost",
                  ).searchParams.get("data")
                : form_body(init)["data"],
        ]);
        expect(calls).toEqual([
            ["PATCH", '[{"id":1,"value":"+1 555 0199"}]'],
            ["DELETE", "[4]"],
            ["DELETE", "[5]"],
            ["DELETE", "[7]"],
        ]);
    });

    it("adds users to a user field from the typeahead", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/users/me/profile_data": () => success_response({}),
        });
        const {container} = render_profile();
        const input = container.querySelector<HTMLInputElement>(".member-pill-input")!;
        input.value = "othe";
        input.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        expect(container.querySelector(".typeahead-item")?.textContent).toContain("Othello");
        input.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}));
        await settle();
        expect(form_body(fetch_mock.mock.calls[0]![1])["data"]).toBe('[{"id":7,"value":[8,12]}]');
    });

    it("updates live from events", () => {
        const {container, update} = render_profile();
        update((draft) => {
            draft.users[11]!.full_name = "Iago 2";
            draft.users[11]!.profile_data = {1: {value: "+44", rendered_value: null}};
            draft.settings_data["avatar_source"] = "G";
        });
        expect(field_control(container, "Name")).toHaveProperty("value", "Iago 2");
        expect(field_control(container, "Phone number")).toHaveProperty("value", "+44");
        expect(container.querySelector(".image-upload-delete")).toBeNull();
        expect(container.querySelector(".profile-avatar-source")?.textContent).toBe(
            "Avatar from Gravatar",
        );
    });

    it("locks what the organization does not let members change", () => {
        const {container} = render_profile({
            role: 400,
            settings: {
                realm_name_changes_disabled: true,
                realm_avatar_changes_disabled: true,
            },
            custom_profile_fields: fields.map((field) => ({...field, editable_by_user: false})),
        });
        expect(field_control(container, "Name")).toHaveProperty("disabled", true);
        const phone = field_control(container, "Phone number");
        expect(phone).toHaveProperty("disabled", true);
        expect(phone.closest<HTMLElement>("[data-tooltip]")!.dataset["tooltip"]).toBe(
            "You are not allowed to change this field. Contact an administrator to update it.",
        );
        expect(container.querySelector<HTMLInputElement>(".member-pill-input")!.hidden).toBe(true);
        expect(container.querySelector(".image-upload-disabled")?.textContent).toBe(
            "Avatar changes are disabled in this organization.",
        );
        expect(container.querySelector(".image-upload-button")).toBeNull();
    });

    it("keeps what the user is typing when an administrator changes the fields", () => {
        const app = render_profile();
        const phone = field_control(app.container, "Phone number");
        phone.focus();
        if (phone instanceof HTMLInputElement) {
            phone.value = "+1 555 0199";
        }
        app.update((draft) => {
            draft.custom_profile_fields = fields.map((field) => ({
                ...field,
                hint: "New hint",
            }));
        });
        expect(app.container.textContent).toContain("New hint");
        expect(document.activeElement).toBe(phone);
        expect(phone).toHaveProperty("value", "+1 555 0199");
    });

    it("marks a required field without a value", () => {
        const {container} = render_profile({
            profile_data: {},
            custom_profile_fields: [{...fields[0]!, required: true}],
        });
        const field = container.querySelector(".profile-custom-field-empty-required")!;
        expect(field.querySelector("label")!.dataset["tooltip"]).toBe(
            "This profile field is required.",
        );
    });

    it("uploads an avatar, and checks its size and type first", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/users/me/avatar": () => success_response({avatar_url: "/new.png"}),
        });
        const {container} = render_profile();
        const file_input = container.querySelector<HTMLInputElement>(".image-upload-input")!;
        const choose = async (file: File): Promise<void> => {
            Object.defineProperty(file_input, "files", {value: [file], configurable: true});
            file_input.dispatchEvent(new Event("change", {bubbles: true}));
            await settle();
        };
        await choose(new File(["x"], "notes.txt", {type: "text/plain"}));
        expect(container.querySelector(".image-upload-error")?.textContent).toBe(
            "File type is not supported.",
        );
        await choose(new File([new Uint8Array(6 * 1024 * 1024)], "big.png", {type: "image/png"}));
        expect(container.querySelector(".image-upload-error")?.textContent).toBe(
            "File size must be at most 5 MiB.",
        );
        expect(fetch_mock).not.toHaveBeenCalled();
        await choose(new File(["png"], "me.png", {type: "image/png"}));
        expect(fetch_mock).toHaveBeenCalledOnce();
        expect(fetch_mock.mock.calls[0]![1]?.body).toBeInstanceOf(FormData);
        expect(container.querySelector(".image-upload-error")).toBeNull();
    });

    it("shows a failed avatar upload's error", async () => {
        stub_fetch_routes({
            "/json/users/me/avatar": () =>
                Response.json(
                    {result: "error", msg: "Avatar changes are disabled", code: "BAD_REQUEST"},
                    {status: 400},
                ),
        });
        const {container} = render_profile();
        const file_input = container.querySelector<HTMLInputElement>(".image-upload-input")!;
        Object.defineProperty(file_input, "files", {
            value: [new File(["png"], "me.png", {type: "image/png"})],
        });
        file_input.dispatchEvent(new Event("change", {bubbles: true}));
        await settle();
        expect(container.querySelector(".image-upload-error")?.textContent).toBe(
            "Avatar changes are disabled",
        );
    });

    it("deletes the avatar after confirmation", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/users/me/avatar": () => success_response({}),
        });
        const {container} = render_profile();
        container.querySelector<HTMLButtonElement>(".image-upload-delete")!.click();
        flush();
        const dialog = container.querySelector("dialog")!;
        expect(dialog.textContent).toContain(
            "Are you sure you want to delete your profile picture?",
        );
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(fetch_mock.mock.calls[0]![1]?.method).toBe("DELETE");
        expect(container.querySelector("dialog")).toBeNull();
    });

    it("previews the profile", () => {
        const {container} = render_profile({
            profile_data: {
                2: {
                    value: "[Hi](https://example.com)",
                    rendered_value: '<p><a href="https://example.com">Hi</a></p>',
                },
                4: {value: "1", rendered_value: null},
                5: {value: "1900-01-01", rendered_value: null},
                6: {value: "https://example.com", rendered_value: null},
                7: {value: "[8, 12]", rendered_value: null},
                9: {value: "he/him", rendered_value: null},
            },
        });
        container.querySelector<HTMLButtonElement>(".profile-preview-button")!.click();
        flush();
        const values: Record<string, Element> = {};
        for (const row of container.querySelectorAll(".profile-preview-field")) {
            values[row.querySelector(".profile-preview-label")!.textContent] =
                row.querySelector(".profile-preview-value")!;
        }
        const biography_link = values["Biography"]!.querySelector("a")!;
        expect(biography_link.textContent).toBe("Hi");
        expect(biography_link.target).toBe("_blank");
        expect(values["Favorite editor"]!.textContent).toBe("Emacs");
        expect(values["Birthday"]!.textContent).toMatch(/1900/);
        expect(values["Website"]!.querySelector("a")?.href).toBe("https://example.com/");
        expect(values["Mentor"]!.textContent).toBe("King Hamlet and Othello, the Moor of Venice");
        expect(values["Pronouns"]!.textContent).toBe("he/him");
        expect(values["Local time"]).toBeDefined();
        expect(container.querySelector(".profile-preview-name")?.textContent).toBe("Iago");
    });
});
