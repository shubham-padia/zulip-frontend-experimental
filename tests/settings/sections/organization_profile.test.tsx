import {flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {OrganizationProfile} from "../../../src/settings/sections/organization_profile.tsx";
import {json_response, stub_fetch_routes, success_response} from "../../fixtures/fetch.ts";
import {
    DESDEMONA,
    HAMLET,
    IAGO,
    button,
    change_select,
    checkbox,
    dev_state,
    has_button,
    request_params,
    settle,
    subsection,
    toggle,
    type_into,
} from "../../fixtures/realm_sections.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    vi.unstubAllGlobals();
});

function render(user_id: number, fields: Record<string, unknown> = {}): RenderedApp {
    rendered = render_with_app(() => <OrganizationProfile />, {
        state: dev_state(user_id, fields),
    });
    return rendered;
}

function choose_file(input: HTMLInputElement, files: File[]): void {
    Object.defineProperty(input, "files", {value: files, configurable: true});
    input.dispatchEvent(new Event("change", {bubbles: true}));
    flush();
}

function png(name = "icon.png", size = 10): File {
    return new File([new Uint8Array(size)], name, {type: "image/png"});
}

describe("OrganizationProfile", () => {
    it("shows the organization's profile", () => {
        const {container} = render(IAGO);
        const profile = subsection(container, "Organization profile");
        expect(profile.querySelector<HTMLInputElement>("#id_realm_name")!.value).toBe("Zulip Dev");
        expect(profile.querySelector<HTMLSelectElement>("#id_realm_org_type")!.value).toBe("10");
        expect(
            profile.querySelector<HTMLTextAreaElement>("#id_realm_description")!.value,
        ).toContain("development environment");
        expect(profile.querySelector(".realm-preview-link")!.getAttribute("href")).toBe(
            "http://localhost:9991/login/?preview=true",
        );
        expect(
            profile.querySelector(":scope .realm-icon-upload img")!.getAttribute("src"),
        ).toContain("gravatar");
        // A Gravatar icon cannot be deleted.
        expect(profile.querySelector(".image-upload-delete")).toBeNull();
    });

    it("saves the profile", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(IAGO);
        const profile = subsection(container, "Organization profile");
        const name = profile.querySelector<HTMLInputElement>("#id_realm_name")!;
        type_into(name, " ");
        expect(button(profile, "Save changes").disabled).toBe(true);
        expect(
            profile.querySelector(".settings-save-button-wrapper")!.getAttribute("data-tooltip"),
        ).toBe("Organization name cannot be empty.");
        type_into(name, "Zulip Test");
        change_select(profile.querySelector("#id_realm_org_type")!, "20");
        toggle(checkbox(profile, "Advertise organization"));
        type_into(profile.querySelector("#id_realm_description")!, "New description");
        button(profile, "Save changes").click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({
            name: "Zulip Test",
            org_type: "20",
            want_advertise_in_communities_directory: "true",
            description: "New description",
        });
        expect(has_button(profile, "Save changes")).toBe(false);
    });

    it("saves with Enter in a field, and says so", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(IAGO);
        const profile = subsection(container, "Organization profile");
        const name = profile.querySelector<HTMLInputElement>("#id_realm_name")!;
        const press_enter = (element: HTMLElement): void => {
            element.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}));
        };
        press_enter(name);
        type_into(name, "Zulip Test");
        // In the description, Enter starts a new line.
        press_enter(profile.querySelector<HTMLElement>("#id_realm_description")!);
        expect(fetch_mock).not.toHaveBeenCalled();
        press_enter(name);
        flush();
        expect(has_button(profile, "Discard")).toBe(false);
        await settle();
        expect(request_params(fetch_mock)).toEqual({name: "Zulip Test"});
        expect(has_button(profile, "Save changes")).toBe(false);
        expect(profile.querySelector("[role=status]")!.textContent).toBe("Saved");
    });

    it("keeps changes made while it saves", async () => {
        stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(IAGO);
        const profile = subsection(container, "Organization profile");
        const name = profile.querySelector<HTMLInputElement>("#id_realm_name")!;
        type_into(name, "Zulip Test");
        button(profile, "Save changes").click();
        flush();
        type_into(name, "Zulip Tests");
        await settle();
        expect(name.value).toBe("Zulip Tests");
        expect(has_button(profile, "Save changes")).toBe(true);
        expect(profile.querySelector("[role=status]")!.textContent).toBe("");
    });

    it("marks an empty description for administrators", () => {
        const app = render(IAGO, {realm_description: ""});
        const description =
            app.container.querySelector<HTMLTextAreaElement>("#id_realm_description")!;
        const is_marked = (): boolean => description.closest(".realm-description-missing") !== null;
        expect(is_marked()).toBe(true);
        type_into(description, "New description");
        expect(is_marked()).toBe(false);
        app.dispose();
        const {container} = render(HAMLET, {realm_description: ""});
        expect(container.querySelector(".realm-description-missing")).toBeNull();
    });

    it("shows other clients' changes", () => {
        const app = render(IAGO);
        app.update((draft) => {
            draft.settings_data["realm_name"] = "Renamed";
            draft.settings_data["realm_icon_url"] = "/user_avatars/2/realm/icon.png";
            draft.settings_data["realm_icon_source"] = "U";
        });
        expect(app.container.querySelector<HTMLInputElement>("#id_realm_name")!.value).toBe(
            "Renamed",
        );
        expect(
            app.container.querySelector(":scope .realm-icon-upload img")!.getAttribute("src"),
        ).toBe("/user_avatars/2/realm/icon.png");
        expect(
            app.container.querySelector(":scope .realm-icon-upload .image-upload-delete"),
        ).not.toBeNull();
    });

    it("shows the organization's first letter when the icon can't be loaded", () => {
        const app = render(IAGO);
        const widget = app.container.querySelector(".realm-icon-upload")!;
        expect(widget.querySelector(".realm-icon-tile")).toBeNull();
        widget.querySelector("img")!.dispatchEvent(new Event("error"));
        flush();
        expect(widget.querySelector("img")).toBeNull();
        expect(widget.querySelector(".realm-icon-tile")!.textContent).toBe("Z");

        // A new icon gets its own chance.
        app.update((draft) => {
            draft.settings_data["realm_icon_url"] = "/user_avatars/2/realm/icon.png";
        });
        expect(widget.querySelector("img")!.getAttribute("src")).toBe(
            "/user_avatars/2/realm/icon.png",
        );
    });

    it("uploads and deletes the icon", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/realm/icon": () => success_response({icon_url: "/x.png"}),
        });
        const {container} = render(IAGO, {realm_icon_source: "U"});
        const widget = container.querySelector<HTMLElement>(".realm-icon-upload")!;
        expect(widget.querySelector(".image-upload-text")!.textContent).toBe("Upload icon");
        const input = widget.querySelector<HTMLInputElement>("input[type=file]")!;
        const click = vi.spyOn(input, "click");
        widget.querySelector<HTMLButtonElement>(".image-upload-button")!.click();
        expect(click).toHaveBeenCalledOnce();
        choose_file(input, [png()]);
        await settle();
        const [path, init] = fetch_mock.mock.calls[0]!;
        expect(path).toBe("/json/realm/icon");
        expect(init!.method).toBe("POST");
        expect(init!.body).toBeInstanceOf(FormData);

        widget.querySelector<HTMLButtonElement>(".image-upload-delete")!.click();
        await settle();
        expect(fetch_mock.mock.calls[1]![1]!.method).toBe("DELETE");
    });

    it("refuses files of the wrong type or size, or more than one", () => {
        const fetch_mock = stub_fetch_routes({});
        const {container} = render(IAGO);
        const widget = container.querySelector<HTMLElement>(".realm-icon-upload")!;
        const input = widget.querySelector<HTMLInputElement>("input[type=file]")!;
        choose_file(input, [new File(["x"], "a.txt", {type: "text/plain"})]);
        expect(widget.querySelector("[role=alert]")!.textContent).toBe(
            "File type is not supported.",
        );
        choose_file(input, [png("big.png", 6 * 1024 * 1024)]);
        expect(widget.querySelector("[role=alert]")!.textContent).toBe(
            "File size must be at most 5 MiB.",
        );
        choose_file(input, [png(), png()]);
        expect(widget.querySelector("[role=alert]")!.textContent).toBe(
            "Please just upload one file.",
        );
        choose_file(input, []);
        expect(fetch_mock).not.toHaveBeenCalled();
    });

    it("shows the server's upload error", async () => {
        stub_fetch_routes({
            "/json/realm/logo": () =>
                json_response(400, {result: "error", msg: "Bad image", code: "BAD_REQUEST"}),
        });
        const {container} = render(DESDEMONA);
        const widget = container.querySelector<HTMLElement>(".realm-logo-night")!;
        choose_file(widget.querySelector("input[type=file]")!, [png()]);
        await settle();
        expect(widget.querySelector("[role=alert]")!.textContent).toBe("Bad image");
    });

    it("uploads and deletes the dark theme logo", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm/logo": () => success_response({})});
        const {container} = render(DESDEMONA, {realm_night_logo_source: "U"});
        const widget = container.querySelector<HTMLElement>(".realm-logo-night")!;
        choose_file(widget.querySelector("input[type=file]")!, [png()]);
        await settle();
        const body = fetch_mock.mock.calls[0]![1]!.body;
        expect(body instanceof FormData && body.get("night")).toBe("true");
        widget.querySelector<HTMLButtonElement>(".image-upload-delete")!.click();
        await settle();
        expect(fetch_mock.mock.calls[1]![0]).toBe("/json/realm/logo?night=true");
        expect(fetch_mock.mock.calls[1]![1]!.method).toBe("DELETE");
    });

    it("shows the light theme logo for the dark theme without its own", () => {
        const {container} = render(IAGO, {
            realm_logo_source: "U",
            realm_logo_url: "/day.png",
            realm_night_logo_url: "/default.svg",
        });
        expect(container.querySelector(":scope .realm-logo-night img")!.getAttribute("src")).toBe(
            "/day.png",
        );
        expect(
            container.querySelector(":scope .realm-logo-day .image-upload-delete"),
        ).not.toBeNull();
        expect(container.querySelector(":scope .realm-logo-night .image-upload-delete")).toBeNull();
    });

    it("limits logos to paid plans", () => {
        const {container} = render(IAGO, {zulip_plan_is_not_limited: false});
        const logo = subsection(container, "Organization logo");
        expect(logo.querySelector(".settings-banner")!.textContent).toContain(
            "Available on Zulip Cloud Standard.",
        );
        expect(logo.querySelector(".image-upload-button")).toBeNull();
    });

    it("shows members the profile read-only", () => {
        const {container} = render(HAMLET);
        expect(container.querySelector<HTMLInputElement>("#id_realm_name")!.disabled).toBe(true);
        expect(container.querySelector(".image-upload-button")).toBeNull();
        expect(container.querySelector(".settings-banner")!.textContent).toBe(
            "Only organization administrators can edit these settings.",
        );
    });
});
