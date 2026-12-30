import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../../src/api/client.ts";
import {UserError} from "../../../src/api/error_text.ts";
import {SettingsDialog} from "../../../src/settings/controls/settings_dialog.tsx";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

// jsdom has no modal dialogs.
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
});

async function settle(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    flush();
}

describe("SettingsDialog", () => {
    it("focuses the first field rather than a help link", () => {
        // As a browser, which focuses the first control.
        HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
            this.open = true;
            this.querySelector<HTMLElement>(":scope a, :scope input")?.focus();
        });
        rendered = render_with_app(() => (
            <SettingsDialog title="Add a new bot" help_url="/help/bots" on_close={vi.fn()}>
                <input type="text" />
            </SettingsDialog>
        ));
        expect(document.activeElement?.tagName).toBe("INPUT");
    });

    it("takes files dropped anywhere on it, and leaves text to its fields", () => {
        const on_drop_files = vi.fn();
        const behind = vi.fn();
        rendered = render_with_app(() => (
            <div onDrop={behind}>
                <SettingsDialog title="Emoji" on_close={vi.fn()} on_drop_files={on_drop_files}>
                    <input type="text" />
                </SettingsDialog>
            </div>
        ));
        const input = rendered.container.querySelector("input")!;
        // jsdom has no DragEvent.
        function send(type: string, files: File[]): Event {
            const event = new Event(type, {bubbles: true, cancelable: true});
            Object.defineProperty(event, "dataTransfer", {
                value: {files, types: files.length > 0 ? ["Files"] : ["text/plain"]},
            });
            input.dispatchEvent(event);
            return event;
        }
        const file = new File(["cake"], "cake.png", {type: "image/png"});
        expect(send("dragover", [file]).defaultPrevented).toBe(true);
        expect(send("drop", [file]).defaultPrevented).toBe(true);
        expect(send("dragover", []).defaultPrevented).toBe(false);
        expect(send("drop", []).defaultPrevented).toBe(false);
        expect(on_drop_files.mock.calls).toEqual([[[file]]]);
        expect(behind).not.toHaveBeenCalled();
    });

    it("submits, and closes once the action succeeds", async () => {
        const on_submit = vi.fn(async (): Promise<void> => {
            await Promise.resolve();
        });
        const on_close = vi.fn();
        rendered = render_with_app(() => (
            <SettingsDialog
                title="Delete linkifier?"
                submit_label="Delete"
                submit_variant="danger"
                on_submit={on_submit}
                on_close={on_close}
            >
                <p>This cannot be undone.</p>
            </SettingsDialog>
        ));
        const dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.open).toBe(true);
        expect(dialog.querySelector("h2")!.textContent).toBe("Delete linkifier?");
        const submit = dialog.querySelector<HTMLButtonElement>("button[type=submit]")!;
        expect(submit.textContent).toBe("Delete");
        expect(submit.classList).toContain("action-button-danger");
        submit.click();
        await settle();
        expect(on_submit).toHaveBeenCalledOnce();
        expect(on_close).toHaveBeenCalledOnce();
    });

    it("shows the server's error and stays open", async () => {
        const on_close = vi.fn();
        rendered = render_with_app(() => (
            <SettingsDialog
                title="Add"
                submit_label="Add"
                on_submit={async () => {
                    await Promise.resolve();
                    throw new ApiError({
                        msg: "Invalid pattern",
                        code: "BAD_REQUEST",
                        http_status: 400,
                    });
                }}
                on_close={on_close}
            >
                <p />
            </SettingsDialog>
        ));
        const dialog = rendered.container.querySelector("dialog")!;
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(dialog.querySelector("[role=alert]")!.textContent).toBe("Invalid pattern");
        expect(on_close).not.toHaveBeenCalled();
    });

    it("says what failed when the error has no message", async () => {
        rendered = render_with_app(() => (
            <SettingsDialog
                title="Add"
                submit_label="Add"
                on_submit={async () => {
                    await Promise.resolve();
                    // As a proxy's error page over HTTP/2.
                    throw new ApiError({msg: "", code: "BAD_RESPONSE", http_status: 502});
                }}
                on_close={vi.fn()}
            >
                <p />
            </SettingsDialog>
        ));
        const dialog = rendered.container.querySelector("dialog")!;
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(dialog.querySelector("[role=alert]")!.textContent).toBe(
            "Could not save the change.",
        );
    });

    it("closes on Cancel, Esc and a click outside, without closing the overlay", () => {
        const on_close = vi.fn();
        rendered = render_with_app(() => (
            <SettingsDialog
                title="Add"
                submit_label="Add"
                on_submit={async (): Promise<void> => {
                    await Promise.resolve();
                }}
                on_close={on_close}
            >
                <p />
            </SettingsDialog>
        ));
        const dialog = rendered.container.querySelector("dialog")!;
        const buttons = dialog.querySelectorAll<HTMLButtonElement>("button");
        buttons[0]!.click();
        const cancel = new Event("cancel", {cancelable: true});
        dialog.dispatchEvent(cancel);
        expect(cancel.defaultPrevented).toBe(true);
        const escape = new KeyboardEvent("keydown", {key: "Escape", bubbles: true});
        const on_document_key = vi.fn();
        document.addEventListener("keydown", on_document_key);
        dialog.dispatchEvent(escape);
        document.removeEventListener("keydown", on_document_key);
        expect(on_document_key).not.toHaveBeenCalled();
        dialog.click();
        expect(on_close).toHaveBeenCalledTimes(3);
    });
    it("can stay open after submit, and hold extra footer buttons", async () => {
        const on_submit = vi.fn(async (): Promise<void> => {
            await Promise.resolve();
        });
        const on_close = vi.fn();
        rendered = render_with_app(() => (
            <SettingsDialog
                title="Your API key"
                submit_label="Get API key"
                keep_open_on_submit={true}
                cancel_label="Close"
                footer_extra={<a class="extra">Download</a>}
                on_submit={on_submit}
                on_close={on_close}
            >
                <p />
            </SettingsDialog>
        ));
        const dialog = rendered.container.querySelector("dialog")!;
        const buttons = [...dialog.querySelectorAll(":scope .dialog-footer > *")];
        expect(buttons.map((element) => element.textContent)).toEqual([
            "Download",
            "Close",
            "Get API key",
        ]);
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(on_submit).toHaveBeenCalledOnce();
        expect(on_close).not.toHaveBeenCalled();
    });

    it("shows only a close button without a submit action", () => {
        rendered = render_with_app(() => (
            <SettingsDialog title="Preview" on_close={vi.fn()}>
                <p />
            </SettingsDialog>
        ));
        const dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.querySelector("button[type=submit]")).toBeNull();
        expect(dialog.querySelector(".dialog-footer")!.textContent).toBe("Close");
    });

    it("disables the submit button on request", () => {
        rendered = render_with_app(() => (
            <SettingsDialog
                title="Change email"
                submit_label="Change"
                submit_disabled={true}
                on_submit={async () => {
                    await Promise.resolve();
                }}
                on_close={vi.fn()}
            >
                <p />
            </SettingsDialog>
        ));
        expect(
            rendered.container.querySelector<HTMLButtonElement>("button[type=submit]")!.disabled,
        ).toBe(true);
    });

    it("shows a form's own error", async () => {
        rendered = render_with_app(() => (
            <SettingsDialog
                title="Add"
                submit_label="Add"
                on_submit={async () => {
                    await Promise.resolve();
                    throw new UserError("Name is required.");
                }}
                on_close={vi.fn()}
            >
                <p />
            </SettingsDialog>
        ));
        const dialog = rendered.container.querySelector("dialog")!;
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(dialog.querySelector("[role=alert]")!.textContent).toBe("Name is required.");
    });

    it("does not submit while disabled, and can only show information", () => {
        const on_submit = vi.fn(async (): Promise<void> => {
            await Promise.resolve();
        });
        rendered = render_with_app(() => (
            <SettingsDialog
                title="Add"
                submit_label="Add"
                submit_disabled
                on_submit={on_submit}
                on_close={vi.fn()}
            >
                <p />
            </SettingsDialog>
        ));
        let dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.disabled).toBe(true);
        dialog.querySelector("form")!.requestSubmit();
        rendered.dispose();

        rendered = render_with_app(() => (
            <SettingsDialog
                title="Details"
                submit_label="Save"
                hide_submit
                on_submit={on_submit}
                on_close={vi.fn()}
            >
                <p />
            </SettingsDialog>
        ));
        dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.querySelector("button[type=submit]")).toBeNull();
        expect(dialog.querySelector(".dialog-footer")!.textContent).toBe("Close");
        dialog.querySelector("form")!.requestSubmit();
        expect(on_submit).not.toHaveBeenCalled();
    });

    it("shows a help link, and can disable submit or hide Cancel", () => {
        rendered = render_with_app(() => (
            <SettingsDialog
                title="API key"
                help_url="/help/bots"
                submit_label="Close"
                submit_disabled
                single_button
                on_submit={async (): Promise<void> => {
                    await Promise.resolve();
                }}
                on_close={vi.fn()}
            >
                <p />
            </SettingsDialog>
        ));
        const dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.querySelector(":scope .dialog-header a")!.getAttribute("href")).toBe(
            "/help/bots",
        );
        const buttons = dialog.querySelectorAll<HTMLButtonElement>(":scope .dialog-footer button");
        expect(buttons).toHaveLength(1);
        expect(buttons[0]!.disabled).toBe(true);
    });

    it("shows a UserError's message", async () => {
        rendered = render_with_app(() => (
            <SettingsDialog
                title="Add"
                submit_label="Add"
                on_submit={async () => {
                    await Promise.resolve();
                    throw new UserError("Alert word already exists!");
                }}
                on_close={vi.fn()}
            >
                <p />
            </SettingsDialog>
        ));
        const dialog = rendered.container.querySelector("dialog")!;
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(dialog.querySelector("[role=alert]")!.textContent).toBe(
            "Alert word already exists!",
        );
    });
});
