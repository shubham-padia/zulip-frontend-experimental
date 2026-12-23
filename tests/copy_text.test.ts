// @vitest-environment jsdom

import {afterEach, expect, it, vi} from "vitest";

import {copy_text} from "../src/copy_text.ts";

function set_exec_command(exec_command: ((command: string) => boolean) | undefined): void {
    if (exec_command === undefined) {
        Reflect.deleteProperty(document, "execCommand");
        return;
    }
    Object.defineProperty(document, "execCommand", {configurable: true, value: exec_command});
}

afterEach(() => {
    set_exec_command(undefined);
    document.body.replaceChildren();
    vi.unstubAllGlobals();
});

// jsdom's navigator has no clipboard, like a page served over plain
// HTTP.
it("copies without the clipboard API", async () => {
    const dialog = document.createElement("dialog");
    const button = document.createElement("button");
    dialog.append(button);
    document.body.append(dialog);
    dialog.setAttribute("open", "");
    button.focus();

    const set_data = vi.fn();
    const containers: (Element | null | undefined)[] = [];
    set_exec_command(() => {
        // Browsers focus the field whose text is selected.
        dialog.querySelector("input")!.focus();
        containers.push(document.activeElement?.parentElement);
        const event = new Event("copy", {bubbles: true, cancelable: true});
        Object.defineProperty(event, "clipboardData", {value: {setData: set_data}});
        document.dispatchEvent(event);
        return true;
    });

    await copy_text("@**King Hamlet**");
    expect(set_data).toHaveBeenCalledExactlyOnceWith("text/plain", "@**King Hamlet**");
    // Nothing outside an open modal can be selected.
    expect(containers).toEqual([dialog]);
    expect(dialog.children).toHaveLength(1);
    expect(document.activeElement).toBe(button);
});

it("uses the clipboard API where there is one", async () => {
    const write_text = vi.fn(async () => {
        await Promise.resolve();
    });
    vi.stubGlobal("navigator", {clipboard: {writeText: write_text}});
    await copy_text("text");
    expect(write_text).toHaveBeenCalledExactlyOnceWith("text");
});

it("reports that nothing was copied", async () => {
    await expect(copy_text("text")).rejects.toThrow("refused");
    set_exec_command(() => false);
    await expect(copy_text("text")).rejects.toThrow("refused");
});
