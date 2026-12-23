import {flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {Dialog, DialogBody, FormDialog} from "../../src/layout/dialog.tsx";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    document.body.replaceChildren();
});

function find(selector: string): HTMLElement {
    const element = document.querySelector<HTMLElement>(selector);
    expect(element, selector).not.toBeNull();
    return element!;
}

function send_event(target: HTMLElement, type: string): void {
    target.dispatchEvent(new Event(type, {bubbles: true, cancelable: true}));
    flush();
}

describe("Dialog", () => {
    it("is named by its title, and gives the focus back", () => {
        const opener = document.createElement("button");
        document.body.append(opener);
        opener.focus();
        rendered = render_with_app(() => (
            <Dialog title="Read receipts" on_close={vi.fn()}>
                <DialogBody>Content</DialogBody>
            </Dialog>
        ));
        const title_id = find("dialog").getAttribute("aria-labelledby");
        expect(find(".dialog-title").id).toBe(title_id);
        find(".dialog-close").focus();
        rendered.dispose();
        rendered = undefined;
        expect(document.activeElement).toBe(opener);
    });

    it("links to its article in the help center", () => {
        rendered = render_with_app(() => (
            <Dialog title="Title" help_url="/help/some-article" on_close={vi.fn()}>
                <DialogBody>Content</DialogBody>
            </Dialog>
        ));
        expect(find(".help-link").getAttribute("href")).toBe("/help/some-article");
        expect(find(".help-link").getAttribute("target")).toBe("_blank");
    });

    it("closes when the user goes to another view", () => {
        const on_close = vi.fn();
        window.history.replaceState(null, "", "#recent");
        rendered = render_with_app(() => (
            <Dialog title="Title" on_close={on_close}>
                <DialogBody>Content</DialogBody>
            </Dialog>
        ));
        // The event of a change from just before it opened.
        window.dispatchEvent(new HashChangeEvent("hashchange"));
        expect(on_close).not.toHaveBeenCalled();
        window.history.replaceState(null, "", "#inbox");
        window.dispatchEvent(new HashChangeEvent("hashchange"));
        expect(on_close).toHaveBeenCalledOnce();
    });

    it("closes with its button, Esc and a click outside it", () => {
        const on_close = vi.fn();
        rendered = render_with_app(() => (
            <Dialog title="Title" on_close={on_close}>
                <DialogBody>
                    <input type="file" />
                </DialogBody>
            </Dialog>
        ));
        find(".dialog-close").click();
        send_event(find("dialog"), "cancel");
        find("dialog").click();
        expect(on_close).toHaveBeenCalledTimes(3);

        // Not when a file picker closes, on a click inside, or when
        // selecting text ends outside.
        send_event(find("input"), "cancel");
        find(".dialog-body").click();
        send_event(find("input"), "pointerdown");
        find("dialog").click();
        expect(on_close).toHaveBeenCalledTimes(3);
    });
});

describe("FormDialog", () => {
    it("closes once it has submitted, or shows why it did not", async () => {
        const on_close = vi.fn();
        const on_submit = vi
            .fn()
            .mockRejectedValueOnce(
                new ApiError({msg: "Invalid name", code: "BAD_REQUEST", http_status: 400}),
            )
            .mockResolvedValueOnce(undefined);
        rendered = render_with_app(() => (
            <FormDialog
                title="Rename"
                submit_label="Save"
                on_submit={on_submit}
                on_close={on_close}
            >
                <input class="name" />
            </FormDialog>
        ));
        expect(document.activeElement).toBe(find(".name"));
        find(".dialog-submit").click();
        flush();
        expect(find(".dialog-submit").getAttribute("aria-disabled")).toBe("true");
        await vi.waitFor(() => {
            expect(find(".dialog-error").textContent).toBe("Invalid name");
        });
        expect(on_close).not.toHaveBeenCalled();
        find(".dialog-submit").click();
        await vi.waitFor(() => {
            expect(on_close).toHaveBeenCalledTimes(1);
        });
        expect(document.querySelector(".dialog-error")).toBeNull();
    });

    it("focuses the button of a dialog without fields", () => {
        rendered = render_with_app(() => (
            <FormDialog
                title="Delete draft"
                submit_label="Delete"
                submit_variant="danger"
                on_submit={vi.fn()}
                on_close={vi.fn()}
            >
                Are you sure?
            </FormDialog>
        ));
        expect(document.activeElement).toBe(find(".dialog-submit"));
        expect(find(".dialog-submit").matches(".action-button-danger")).toBe(true);
    });
});
