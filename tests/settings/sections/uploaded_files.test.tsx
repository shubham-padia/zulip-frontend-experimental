import {flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {UploadedFilesSection} from "../../../src/settings/sections/uploaded_files.tsx";
import type {AppActions} from "../../../src/state/types.ts";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_channel_message, make_direct_message} from "../../fixtures/example_message.ts";
import {make_user} from "../../fixtures/example_user.ts";
import {json_response, stub_fetch_routes, success_response} from "../../fixtures/fetch.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";
import {
    capture_link_clicks,
    cell_texts,
    click,
    settle,
    type_into,
} from "../../fixtures/settings_section.ts";

let rendered: RenderedApp | undefined;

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

function render_section({
    actions = {},
    ...fields
}: Parameters<typeof make_app_state>[0] & {actions?: Partial<AppActions>} = {}): RenderedApp {
    rendered = render_with_app(() => <UploadedFilesSection />, {
        state: make_app_state({
            settings_data: {
                zulip_feature_level: 527,
                realm_upload_quota_mib: 8,
                realm_plan_type: 2,
            },
            ...fields,
        }),
        actions,
    });
    return rendered;
}

function storage_text(container: HTMLElement): string | undefined {
    return container.querySelector(".upload-storage-total")?.textContent;
}

function delete_button(container: HTMLElement, attachment_id: number): HTMLButtonElement {
    return container.querySelector(
        `[data-attachment-id="${CSS.escape(String(attachment_id))}"] button[aria-label=Delete]`,
    )!;
}

function question(container: HTMLElement): HTMLElement | null {
    return container.querySelector("[role=alertdialog]");
}

function question_button(container: HTMLElement, label: string): HTMLButtonElement {
    return [...question(container)!.querySelectorAll("button")].find(
        (button) => button.textContent === label,
    )!;
}

describe("UploadedFilesSection", () => {
    it("loads the files, newest first, with the quota", async () => {
        stub_attachments();
        const {container} = render_section();
        expect(container.textContent).toContain("Loading…");
        await settle();
        expect(cell_texts(container, 1)).toEqual(["notes.txt", "photo.png"]);
        expect(cell_texts(container, 2)).toEqual(["#42+1", "In no message"]);
        expect(cell_texts(container, 3)).toEqual(["Nov 15, 2023", "Sep 14, 2020"]);
        expect(cell_texts(container, 4)).toEqual(["4.5 KB", "12 MB"]);
        expect(storage_text(container)).toBe("Zulip Dev 1 MB of 8 MB used");
        expect(container.querySelector(".upload-storage-own")!.textContent).toBe("11 MB yours");
        expect(container.querySelector("[role=meter]")!.getAttribute("aria-valuenow")).toBe("13");

        click(container.querySelectorAll<HTMLButtonElement>(":scope th button")[3]!);
        expect(cell_texts(container, 1)).toEqual(["notes.txt", "photo.png"]);
        click(container.querySelectorAll<HTMLButtonElement>(":scope th button")[1]!);
        expect(cell_texts(container, 1)).toEqual(["notes.txt", "photo.png"]);
        click(container.querySelector<HTMLButtonElement>(":scope th button")!);
        click(container.querySelector<HTMLButtonElement>(":scope th button")!);
        expect(cell_texts(container, 1)).toEqual(["photo.png", "notes.txt"]);

        type_into(container.querySelector<HTMLInputElement>(".settings-filter-input")!, "PHO");
        expect(cell_texts(container, 1)).toEqual(["photo.png"]);
        type_into(container.querySelector<HTMLInputElement>(".settings-filter-input")!, "zzz");
        expect(container.querySelector(".empty-list-text")!.textContent).toBe(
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
        expect(guest.container.querySelector(".upload-storage")).toBeNull();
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
        expect(empty.container.querySelector(".empty-list-text")!.textContent).toBe(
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
        expect(storage_text(container)).toBe("Zulip Dev 0 B of 8 MB used");
    });

    it("links to each file, and downloads it", async () => {
        stub_attachments();
        const links = capture_link_clicks();
        const {container} = render_section();
        await settle();
        const link = container.querySelector<HTMLAnchorElement>(":scope tbody a")!;
        expect([link.getAttribute("href"), link.target]).toEqual([
            "/user_uploads/2/aa/notes.txt",
            "_blank",
        ]);
        click(container.querySelector<HTMLButtonElement>("button[aria-label=Download]")!);
        expect(links.map((download) => [download.pathname, download.download])).toEqual([
            ["/user_uploads/download/2/aa/notes.txt", "notes.txt"],
        ]);
    });

    it("names the conversations that files are in", async () => {
        stub_attachments();
        const {container, actions, update} = render_section();
        await settle();
        // Only the first message, until the user asks for the others.
        expect(actions.calls).toEqual([["load_messages", [42]]]);
        update((draft) => {
            draft.messages[42] = make_channel_message({id: 42, stream_id: 9, topic: "lunch"});
        });
        const links = (): HTMLAnchorElement[] => [
            ...container.querySelectorAll<HTMLAnchorElement>("a.file-conversation"),
        ];
        expect(links().map((link) => link.textContent)).toEqual(["Denmarklunch"]);
        expect(links()[0]!.getAttribute("href")).toBe(
            "#narrow/channel/9-Denmark/topic/lunch/near/42",
        );

        click(container.querySelector<HTMLButtonElement>(".file-conversations-more")!);
        await settle();
        expect(document.activeElement).toBe(links()[1]);
        expect(actions.calls[1]).toEqual(["load_messages", [43]]);
        expect(links()[1]!.textContent).toBe("#43");
        update((draft) => {
            draft.messages[43] = make_direct_message({id: 43, recipient_ids: [8, 11]});
            draft.messages[42] = make_channel_message({id: 42, stream_id: 404, topic: ""});
        });
        expect(links().map((link) => link.textContent)).toEqual([
            "Unknown channelgeneral chat",
            "King Hamlet",
        ]);
        update((draft) => {
            draft.messages[43] = make_direct_message({id: 43, recipient_ids: [11]});
        });
        expect(links()[1]!.textContent).toBe("Messages with yourself");
    });

    it("shows the numbers of messages that it can't get", async () => {
        stub_attachments();
        const answer = Promise.withResolvers<never>();
        const {container} = render_section({actions: {load_messages: async () => answer.promise}});
        await settle();
        expect(container.querySelector(".file-conversation-loading")).not.toBeNull();
        answer.reject(new Error("offline"));
        await settle();
        expect(cell_texts(container, 2)[0]).toBe("#42+1");
        expect(container.querySelector(".file-conversation-loading")).toBeNull();
        expect(container.querySelector("a.file-conversation")!.getAttribute("href")).toBe(
            "#narrow/id/42",
        );
    });

    it("asks for the messages again once the network is back", async () => {
        stub_attachments();
        const load_messages = vi
            .fn<AppActions["load_messages"]>()
            .mockRejectedValueOnce(new TypeError("Failed to fetch"))
            .mockResolvedValue();
        render_section({actions: {load_messages}});
        await settle();
        expect(load_messages.mock.calls).toEqual([[[42]]]);
        window.dispatchEvent(new Event("online"));
        await settle();
        expect(load_messages.mock.calls).toEqual([[[42]], [[42]]]);
    });

    it("asks again for a message that a new event queue starts without", async () => {
        stub_attachments();
        const load_messages = vi.fn<AppActions["load_messages"]>(async () => {
            rendered!.update((draft) => {
                draft.messages[42] = make_channel_message({id: 42, stream_id: 9, topic: "lunch"});
            });
            await Promise.resolve();
        });
        const {container, update} = render_section({actions: {load_messages}});
        await settle();
        update((draft) => {
            draft.messages = {};
        });
        await settle();
        expect(load_messages.mock.calls).toEqual([[[42]], [[42]]]);
        expect(container.querySelector("a.file-conversation")!.textContent).toBe("Denmarklunch");
    });

    it("warns when the storage is nearly full, and starts with the largest files", async () => {
        stub_attachments({
            "/json/attachments": () =>
                success_response({attachments, upload_space_used: 7.75 * 1024 * 1024}),
        });
        const {container} = render_section();
        await settle();
        expect(container.querySelector(".settings-banner")!.textContent).toBe(
            "Zulip Dev has 256 KB left. When it is full, nobody can upload anything.",
        );
        expect(cell_texts(container, 1)).toEqual(["photo.png", "notes.txt"]);
    });

    it("shows no bar for an organization without a limit", async () => {
        stub_attachments();
        const {container} = render_section({
            settings_data: {zulip_feature_level: 527, realm_upload_quota_mib: null},
        });
        await settle();
        expect(storage_text(container)).toBe("Zulip Dev 1 MB used");
        expect(container.querySelector("[role=meter]")).toBeNull();
    });

    it("shows a small picture of an image, or else the sign of its kind", async () => {
        stub_attachments();
        const {container} = render_section({
            settings_data: {
                server_thumbnail_formats: [
                    {name: "840x560.webp", max_width: 840, format: "webp", animated: false},
                    {name: "840x560-anim.webp", max_width: 840, format: "webp", animated: true},
                ],
            },
        });
        await settle();
        const pictures = [...container.querySelectorAll<HTMLElement>(".file-picture")];
        expect(pictures.map((picture) => picture.dataset["fileKind"])).toEqual([
            "document",
            "image",
        ]);
        expect(pictures[0]!.querySelector("svg")).not.toBeNull();
        const image = pictures[1]!.querySelector("img")!;
        expect(image.getAttribute("src")).toBe(
            "/user_uploads/thumbnail/2/bb/photo.png/840x560.webp",
        );
        image.dispatchEvent(new Event("error"));
        flush();
        expect(pictures[1]!.querySelector("img")).toBeNull();
        expect(pictures[1]!.querySelector("svg")).not.toBeNull();
    });

    it("deletes a file after a question in its row", async () => {
        const fetch_mock = stub_attachments({
            "/json/attachments/1": () => success_response({}),
        });
        const {container} = render_section();
        await settle();
        click(delete_button(container, 1));
        expect(document.activeElement).toBe(question_button(container, "Keep"));
        expect(question(container)!.textContent).toContain("Delete notes.txt?");
        expect(question(container)!.textContent).toContain(
            "Its messages stay, but the file is gone for everybody. This cannot be undone.",
        );
        question_button(container, "Delete").focus();
        click(question_button(container, "Delete"));
        // It is too late to keep it.
        expect(document.activeElement).toBe(question_button(container, "Delete"));
        question_button(container, "Delete").click();
        click(question_button(container, "Keep"));
        expect(question(container)).not.toBeNull();
        await settle();
        expect(fetch_mock.mock.calls).toHaveLength(2);
        expect(fetch_mock.mock.calls[1]![1]!.method).toBe("DELETE");
        expect(question(container)).toBeNull();
        expect(cell_texts(container, 1)).toEqual(["photo.png"]);
        expect(document.activeElement).toBe(delete_button(container, 2));
    });

    it("goes to the next file when the server tells of the deletion first", async () => {
        const more = [...attachments, {...attachments[0]!, id: 3, name: "third.txt"}];
        const response = Promise.withResolvers<Response>();
        stub_attachments({
            "/json/attachments": () =>
                success_response({attachments: more, upload_space_used: 1_048_576}),
            "/json/attachments/3": async () => response.promise,
        });
        const {container, update} = render_section();
        await settle();
        expect(cell_texts(container, 1)).toEqual(["notes.txt", "third.txt", "photo.png"]);
        click(delete_button(container, 3));
        question_button(container, "Delete").focus();
        click(question_button(container, "Delete"));
        update((draft) => {
            draft.settings_data["attachment_changes"] = {
                by_id: {3: null},
                upload_space_used: 0,
            };
        });
        expect(cell_texts(container, 1)).toEqual(["notes.txt", "photo.png"]);
        response.resolve(success_response({}));
        await settle();
        expect(document.activeElement).toBe(delete_button(container, 2));
    });

    it("does not take the focus from the filter, or open another question", async () => {
        const response = Promise.withResolvers<Response>();
        stub_attachments({"/json/attachments/1": async () => response.promise});
        const {container} = render_section();
        await settle();
        click(delete_button(container, 1));
        click(question_button(container, "Delete"));
        click(delete_button(container, 2));
        expect(question(container)!.textContent).toContain("notes.txt");
        const filter = container.querySelector<HTMLInputElement>("input")!;
        filter.focus();
        response.resolve(success_response({}));
        await settle();
        expect(question(container)).toBeNull();
        expect(document.activeElement).toBe(filter);
    });

    it("leaves the focus in the filter when the question shows again", async () => {
        stub_attachments();
        const {container} = render_section();
        await settle();
        click(delete_button(container, 1));
        const filter = container.querySelector<HTMLInputElement>("input")!;
        filter.focus();
        for (const value of ["photo", ""]) {
            filter.value = value;
            filter.dispatchEvent(new InputEvent("input", {bubbles: true}));
            flush();
        }
        expect(question(container)).not.toBeNull();
        expect(document.activeElement).toBe(filter);
    });

    it("keeps the file on Keep and Esc", async () => {
        stub_attachments();
        const {container, update} = render_section();
        await settle();
        click(delete_button(container, 2));
        expect(question(container)!.textContent).toContain("It is in no message.");
        click(question_button(container, "Keep"));
        expect(question(container)).toBeNull();
        expect(document.activeElement).toBe(delete_button(container, 2));

        update((draft) => {
            draft.settings_data["attachment_changes"] = {
                by_id: {1: {...attachments[0], message_ids: [42]}},
                upload_space_used: 0,
            };
            draft.messages[42] = make_channel_message({id: 42, stream_id: 9});
        });
        click(delete_button(container, 1));
        expect(question(container)!.textContent).toContain("The message in Denmark stays,");
        const esc = new KeyboardEvent("keydown", {key: "Escape", bubbles: true, cancelable: true});
        document.activeElement!.dispatchEvent(esc);
        flush();
        expect(esc.defaultPrevented).toBe(true);
        expect(question(container)).toBeNull();
        expect(document.activeElement).toBe(delete_button(container, 1));
    });

    it("says why a file could not be deleted", async () => {
        stub_attachments({
            "/json/attachments/1": () =>
                json_response(400, {result: "error", msg: "Nope", code: "BAD_REQUEST"}),
        });
        const {container} = render_section();
        await settle();
        click(delete_button(container, 1));
        click(question_button(container, "Delete"));
        await settle();
        expect(question(container)!.querySelector("[role=alert]")!.textContent).toBe(
            "Failed: Nope",
        );
        expect(question_button(container, "Delete").getAttribute("aria-disabled")).toBeNull();
    });
});
