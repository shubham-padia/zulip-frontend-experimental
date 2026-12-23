import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {use_page_drops} from "../../src/compose/compose_page_drops.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

// jsdom has no DragEvent or DataTransfer.
class FakeDragEvent extends Event {
    readonly dataTransfer: DataTransfer | null;
    constructor(type: string, init: DragEventInit) {
        super(type, init);
        this.dataTransfer = init.dataTransfer ?? null;
    }
}

const open_box = vi.fn<() => void>();
const on_files = vi.fn<(transfer: DataTransfer) => void>();
let is_open: boolean;
let dispose: () => void;

beforeEach(() => {
    vi.stubGlobal("DragEvent", FakeDragEvent);
    is_open = false;
    ({dispose} = render_with_app(() => {
        use_page_drops({is_open: () => is_open, open_box, on_files});
        return undefined;
    }));
});

afterEach(() => {
    dispose();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
    document.body.replaceChildren();
});

// Whether the app took the drop.
function drop(target: Element = document.body, files = [new File(["x"], "x.txt")]): boolean {
    const event = new Event("drop", {bubbles: true, cancelable: true});
    Object.defineProperty(event, "dataTransfer", {value: {files, types: ["Files"]}});
    target.dispatchEvent(event);
    return event.defaultPrevented;
}

it("opens the box for the files, unless it is open", () => {
    expect(drop()).toBe(true);
    expect(open_box).toHaveBeenCalledOnce();
    expect(on_files).toHaveBeenCalledOnce();
    is_open = true;
    expect(drop()).toBe(true);
    expect(open_box).toHaveBeenCalledOnce();
    expect(on_files).toHaveBeenCalledTimes(2);
});

it("leaves drops without files, and those that something else took", () => {
    expect(drop(document.body, [])).toBe(false);
    const box = document.createElement("div");
    box.addEventListener("drop", (event) => {
        event.preventDefault();
    });
    document.body.append(box);
    drop(box);
    expect(on_files).not.toHaveBeenCalled();
});

it("gives the files to the last message edit form that is open", () => {
    const form = (readonly: boolean): HTMLFormElement => {
        const element = document.createElement("form");
        element.className = "message-edit-form";
        const textarea = document.createElement("textarea");
        textarea.className = "message-edit-textarea";
        textarea.readOnly = readonly;
        element.append(textarea);
        document.body.append(element);
        return element;
    };
    const dropped: string[] = [];
    for (const [name, element] of [
        ["first", form(false)],
        ["last", form(false)],
        // Viewing a message's source is not editing it.
        ["source", form(true)],
    ] as const) {
        element.addEventListener("drop", (event) => {
            dropped.push(`${name}: ${event.dataTransfer!.files[0]!.name}`);
        });
    }
    expect(drop()).toBe(true);
    expect(dropped).toEqual(["last: x.txt"]);
    expect(open_box).not.toHaveBeenCalled();
    expect(on_files).not.toHaveBeenCalled();
});
