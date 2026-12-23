// @vitest-environment jsdom

import {afterEach, expect, it} from "vitest";

import {open_modal_dialog} from "../../src/layout/modal_dialog.ts";
import {stub_dialog_api} from "../fixtures/dialog.ts";

afterEach(() => {
    document.body.replaceChildren();
});

function make_page(): {button: HTMLButtonElement; dialog: HTMLDialogElement} {
    const button = document.createElement("button");
    const dialog = document.createElement("dialog");
    document.body.append(button, dialog);
    return {button, dialog};
}

it("gives the focus back once the dialog is closed", () => {
    stub_dialog_api();
    const {button, dialog} = make_page();
    const input = document.createElement("input");
    dialog.append(input);
    button.focus();
    const close_dialog = open_modal_dialog(dialog);
    expect(dialog.open).toBe(true);
    input.focus();

    // Outside an open modal dialog, everything is inert.
    let was_open_on_focus: boolean | undefined;
    button.addEventListener("focus", () => {
        was_open_on_focus = dialog.open;
    });
    close_dialog();
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(button);
    expect(was_open_on_focus).toBe(false);
});

it("leaves the focus alone when the opener is gone", () => {
    stub_dialog_api();
    const {button, dialog} = make_page();
    button.focus();
    const close_dialog = open_modal_dialog(dialog);
    button.remove();
    close_dialog();
    expect(document.activeElement).toBe(document.body);
});
