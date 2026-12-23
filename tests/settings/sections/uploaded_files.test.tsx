import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {UploadedFilesSection} from "../../../src/settings/sections/uploaded_files.tsx";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_user} from "../../fixtures/example_user.ts";
import {json_response, stub_fetch_routes, success_response} from "../../fixtures/fetch.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";
import {
    capture_link_clicks,
    cell_texts,
    click,
    settle,
    stub_dialogs,
    type_into,
} from "../../fixtures/settings_section.ts";

let rendered: RenderedApp | undefined;

beforeEach(stub_dialogs);

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    vi.unstubAllGlobals();
});

// Both times are at 10:00 UTC, so their dates are the same in every
// time zone from UTC-10 to UTC+13.
const attachments = [
    {
        id: 1,
        name: "notes.txt",
        path_id: "2/aa/notes.txt",
        size: 4500,
        create_time: 1_700_042_400,
        message_ids: [42, 43],
    },
    {
        id: 2,
        name: "photo.png",
        path_id: "2/bb/photo.png",
        size: 12_000_000,
        create_time: 1_600_077_600,
        message_ids: [],
    },
];

function stub_attachments(extra = {}): ReturnType<typeof stub_fetch_routes> {
    return stub_fetch_routes({
        "/json/attachments": () => success_response({attachments, upload_space_used: 1_048_576}),
        ...extra,
    });
}

function render_section(fields: Parameters<typeof make_app_state>[0] = {}): RenderedApp {
    rendered = render_with_app(() => <UploadedFilesSection />, {
        state: make_app_state({
            settings_data: {
                zulip_feature_level: 527,
                realm_upload_quota_mib: 8,
                realm_plan_type: 2,
            },
            ...fields,
        }),
    });
    return rendered;
}

describe("UploadedFilesSection", () => {
    it("loads the files, newest first, with the quota", async () => {
        stub_attachments();
        const {container} = render_section();
        expect(container.textContent).toContain("Loading…");
        await settle();
        expect(cell_texts(container, 1)).toEqual(["notes.txt", "photo.png"]);
        expect(cell_texts(container, 2)).toEqual(["Nov 15, 2023", "Sep 14, 2020"]);
        expect(cell_texts(container, 3)).toEqual(["#42#43", ""]);
        expect(cell_texts(container, 4)).toEqual(["4.5 KB", "12 MB"]);
        expect(container.querySelector(".settings-upload-quota")!.textContent).toBe(
            "Your organization is using 12.5% of your 8 MB file storage quota. Upgrade for more space.",
        );

        click(container.querySelectorAll<HTMLButtonElement>(":scope th button")[3]!);
        expect(cell_texts(container, 1)).toEqual(["notes.txt", "photo.png"]);
        click(container.querySelectorAll<HTMLButtonElement>(":scope th button")[2]!);
        expect(cell_texts(container, 1)).toEqual(["notes.txt", "photo.png"]);
        click(container.querySelector<HTMLButtonElement>(":scope th button")!);
        click(container.querySelector<HTMLButtonElement>(":scope th button")!);
        expect(cell_texts(container, 1)).toEqual(["photo.png", "notes.txt"]);

        type_into(container.querySelector<HTMLInputElement>(".settings-filter-input")!, "PHO");
        expect(cell_texts(container, 1)).toEqual(["photo.png"]);
        type_into(container.querySelector<HTMLInputElement>(".settings-filter-input")!, "zzz");
        expect(container.querySelector(".settings-empty-state")!.textContent).toBe(
            "No uploaded files match your current filter.",
        );
    });

    it("shows the upgrade link to administrators only, and no quota to guests", async () => {
        stub_attachments();
        const admin = render_section({
            users: {11: make_user({user_id: 11, role: 200})},
        });
        await settle();
        expect(admin.container.querySelector("a[href='/upgrade/']")).not.toBeNull();
        admin.dispose();

        stub_attachments();
        const guest = render_section({
            users: {11: make_user({user_id: 11, role: 600, is_guest: true})},
        });
        await settle();
        expect(guest.container.querySelector(".settings-upload-quota")).toBeNull();
    });

    it("says when loading fails or there are no files", async () => {
        stub_fetch_routes({
            "/json/attachments": () =>
                json_response(400, {result: "error", msg: "Nope", code: "BAD_REQUEST"}),
        });
        const failed = render_section();
        await settle();
        expect(failed.container.textContent).toContain("Failed: Nope");
        failed.dispose();

        stub_fetch_routes({
            "/json/attachments": () => success_response({attachments: [], upload_space_used: 0}),
        });
        const empty = render_section();
        await settle();
        expect(empty.container.querySelector(".settings-empty-state")!.textContent).toBe(
            "You have not uploaded any files.",
        );
    });

    it("follows attachment events", async () => {
        stub_attachments();
        const {container, update} = render_section();
        await settle();
        update((draft) => {
            draft.settings_data["attachment_changes"] = {
                by_id: {1: null},
                upload_space_used: 0,
            };
        });
        expect(cell_texts(container, 1)).toEqual(["photo.png"]);
        expect(container.querySelector(".settings-upload-quota")!.textContent).toContain(
            "using 0.0%",
        );
    });

    it("opens and downloads files through an object URL", async () => {
        stub_attachments();
        const links = capture_link_clicks();
        const {container, actions} = render_section();
        await settle();
        container
            .querySelector<HTMLAnchorElement>(":scope tbody a")!
            .dispatchEvent(new MouseEvent("click", {bubbles: true, cancelable: true}));
        click(container.querySelector<HTMLButtonElement>("button[aria-label=Download]")!);
        await settle();
        expect(actions.calls).toEqual([
            ["get_upload_url", "/user_uploads/2/aa/notes.txt"],
            ["get_upload_url", "/user_uploads/2/aa/notes.txt"],
        ]);
        expect(links.map((link) => [link.target, link.download])).toEqual([
            ["_blank", ""],
            ["", "notes.txt"],
        ]);
    });

    it("shows an error if a file cannot be fetched", async () => {
        stub_attachments();
        const {container} = render_section({});
        rendered!.actions.get_upload_url = async () => {
            await Promise.resolve();
            throw new Error("Gone");
        };
        await settle();
        click(container.querySelector<HTMLButtonElement>("button[aria-label=Download]")!);
        await settle();
        expect(
            Array.from(
                container.querySelectorAll(".settings-banner"),
                (banner) => banner.textContent,
            ),
        ).toContain("Could not fetch notes.txt.");
    });

    it("deletes a file after confirmation", async () => {
        const fetch_mock = stub_attachments({
            "/json/attachments/1": () => success_response({}),
        });
        const {container} = render_section();
        await settle();
        click(container.querySelector<HTMLButtonElement>("button[aria-label=Delete]")!);
        const dialog = container.querySelector("dialog")!;
        expect(dialog.querySelector("strong")!.textContent).toBe("notes.txt");
        expect(dialog.textContent).toContain("This action cannot be undone.");
        click(dialog.querySelector<HTMLButtonElement>("button[type=submit]")!);
        await settle();
        expect(fetch_mock.mock.calls[1]![1]!.method).toBe("DELETE");
        expect(container.querySelector("dialog")).toBeNull();
    });
});
