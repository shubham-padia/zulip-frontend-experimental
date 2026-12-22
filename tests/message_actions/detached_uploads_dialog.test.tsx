import {flush} from "solid-js";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {
    DetachedUploadsDialog,
    suggest_delete_uploads,
} from "../../src/message_actions/detached_uploads_dialog.tsx";
import {stub_dialog_api} from "../fixtures/dialog.ts";
import {json_response, request_url, success_response} from "../fixtures/fetch.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let app: RenderedApp;

beforeEach(() => {
    stub_dialog_api();
    app = render_with_app(() => <DetachedUploadsDialog />);
});

afterEach(() => {
    app.dispose();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
    flush();
}

const dialog = (): HTMLDialogElement | null => document.querySelector("dialog");
const file_names = (): string[] =>
    [...document.querySelectorAll(".detached-upload-link")].map((link) => link.textContent);

const files = [
    {id: 1, name: "plan.pdf", path_id: "2/plan.pdf"},
    {id: 2, name: "photo.png", path_id: "2/photo.png"},
];

it("stays closed when the edit detached no file", () => {
    suggest_delete_uploads([]);
    flush();
    expect(dialog()).toBeNull();
});

it("deletes the files, keeping those that fail to try again", async () => {
    let photo_fails = true;
    const deleted: string[] = [];
    vi.stubGlobal(
        "fetch",
        vi.fn<typeof fetch>(async (input) => {
            const path = new URL(request_url(input), "http://localhost").pathname;
            await Promise.resolve();
            if (path.endsWith("/attachments/2") && photo_fails) {
                return json_response(400, {result: "error", msg: "No", code: "BAD_REQUEST"});
            }
            deleted.push(path);
            return success_response({});
        }),
    );
    suggest_delete_uploads(files);
    flush();
    expect(file_names()).toEqual(["plan.pdf", "photo.png"]);
    const submit = dialog()!.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    submit.click();
    await settle();
    expect(file_names()).toEqual(["photo.png"]);
    expect(dialog()!.querySelector('[role="alert"]')!.textContent).toBe(
        "One or more files could not be deleted.",
    );
    photo_fails = false;
    submit.click();
    await settle();
    expect(dialog()).toBeNull();
    expect(deleted.map((path) => path.split("/").at(-1))).toEqual(["1", "2"]);
});
