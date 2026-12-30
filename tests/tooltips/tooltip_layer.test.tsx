import type {JSX} from "@solidjs/web";
import {render} from "@solidjs/web";
import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {install_keyboard_used} from "../../src/keyboard_used.ts";
import {LONG_PRESS_MS} from "../../src/long_press.ts";
import {install_pointer_moved} from "../../src/pointer_moved.ts";
import {
    LONG_HOVER_DELAY_MS,
    TOOLTIP_DELAY_MS,
    create_tooltip,
    tooltip_hotkey_label,
} from "../../src/tooltips/tooltip.tsx";
import {TOOLTIP_WARM_MS, TooltipLayer, tooltip_anchor} from "../../src/tooltips/tooltip_layer.tsx";

let dispose: (() => void) | undefined;
let pointer_x = 0;

function pointer(type: string, target: EventTarget, pointer_type = "mouse"): void {
    pointer_x += 1;
    const event = new Event(type, {bubbles: true});
    Object.defineProperties(event, {
        pointerType: {value: pointer_type},
        isPrimary: {value: true},
        clientX: {value: pointer_x},
        clientY: {value: 0},
        relatedTarget: {value: null},
    });
    target.dispatchEvent(event);
}

function tooltip(): HTMLElement | null {
    return document.querySelector<HTMLElement>("[role='tooltip']");
}

function add_button(attributes: Record<string, string>): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    for (const [name, value] of Object.entries(attributes)) {
        button.setAttribute(name, value);
    }
    const icon = document.createElement("span");
    icon.className = "icon";
    button.append(icon);
    document.body.append(button);
    return button;
}

beforeEach(() => {
    vi.useFakeTimers();
    const container = document.createElement("div");
    document.body.append(container);
    dispose = render(() => <TooltipLayer />, container);
    flush();
});

afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe("TooltipLayer", () => {
    it("shows a control's tooltip after Frosted's delay, and hides when the pointer leaves", () => {
        const star = add_button({"aria-label": "Star message", "data-tooltip": "Star message"});
        const other = add_button({});
        pointer("pointerover", star.querySelector(".icon")!);
        vi.advanceTimersByTime(TOOLTIP_DELAY_MS - 1);
        flush();
        expect(tooltip()).toBeNull();
        vi.advanceTimersByTime(1);
        flush();
        expect(tooltip()?.textContent).toBe("Star message");
        // Moving within the control keeps the tooltip.
        pointer("pointerover", star);
        flush();
        expect(tooltip()).not.toBeNull();

        pointer("pointerover", other);
        flush();
        expect(tooltip()).toBeNull();
    });

    it("shows the next control's tooltip at once along a toolbar", () => {
        const bold = add_button({"data-tooltip": "Bold"});
        const italic = add_button({"data-tooltip": "Italic"});
        const name = add_button({"data-tooltip": "Name", "data-tooltip-slow": ""});
        const gap = add_button({});
        pointer("pointerover", bold);
        vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
        flush();
        pointer("pointerover", gap);
        vi.advanceTimersByTime(TOOLTIP_WARM_MS - 1);
        pointer("pointerover", italic);
        flush();
        expect(tooltip()?.textContent).toBe("Italic");

        // One that waits longer on purpose still does.
        pointer("pointerover", name);
        flush();
        expect(tooltip()).toBeNull();

        // Nor does it show at once after a while, or after a press.
        pointer("pointerover", gap);
        vi.advanceTimersByTime(TOOLTIP_WARM_MS);
        pointer("pointerover", bold);
        flush();
        expect(tooltip()).toBeNull();
        vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
        flush();
        expect(tooltip()?.textContent).toBe("Bold");
        pointer("pointerdown", bold);
        pointer("pointerover", italic);
        flush();
        expect(tooltip()).toBeNull();
    });

    it("shows a note under the text", () => {
        const link = add_button({"data-tooltip": "cat.png", "data-tooltip-note": "Click to view."});
        pointer("pointerover", link);
        vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
        flush();
        expect(tooltip()?.querySelector(".tooltip-note")?.textContent).toBe("Click to view.");
        expect(tooltip()?.textContent).toBe("cat.pngClick to view.");
    });

    it("shows an emoji enlarged above its name, after a longer delay", () => {
        const status = add_button({"data-tooltip": ":smile:", "data-tooltip-emoji": ""});
        const image = document.createElement("img");
        image.src = "/smile.png";
        status.append(image);
        const without_emoji = add_button({"data-tooltip": "Edit message"});

        pointer("pointerover", image);
        vi.advanceTimersByTime(LONG_HOVER_DELAY_MS - 1);
        flush();
        expect(tooltip()).toBeNull();
        vi.advanceTimersByTime(1);
        flush();
        expect(tooltip()?.textContent).toBe(":smile:");
        expect(tooltip()?.querySelector("img")?.src).toBe(image.src);

        pointer("pointerover", without_emoji);
        vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
        flush();
        expect(tooltip()?.textContent).toBe("Edit message");
        expect(tooltip()?.querySelector("img")).toBeNull();
    });

    it("shows a name only where it is cut off, else what is around it", () => {
        const link = add_button({"data-tooltip": "View channel"});
        const name = link.querySelector<HTMLElement>(".icon")!;
        name.dataset["tooltip"] = "A very long channel name";
        name.dataset["tooltipTruncated"] = "";
        expect(tooltip_anchor(name)).toBe(link);
        vi.spyOn(name, "scrollWidth", "get").mockReturnValue(200);
        vi.spyOn(name, "clientWidth", "get").mockReturnValue(100);
        expect(tooltip_anchor(name)).toBe(name);
        pointer("pointerover", name);
        vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
        flush();
        expect(tooltip()).toBeNull();
        vi.advanceTimersByTime(LONG_HOVER_DELAY_MS - TOOLTIP_DELAY_MS);
        flush();
        expect(tooltip()?.textContent).toBe("A very long channel name");
    });

    it("shows the hotkey hint in key chips", () => {
        const button = add_button({"data-tooltip": "Edit message", "data-tooltip-hotkey": "E"});
        pointer("pointerover", button);
        vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
        flush();
        expect(tooltip()?.querySelector(".tooltip-hotkey")?.textContent).toBe("E");
        expect(tooltip()?.firstChild?.textContent).toBe("Edit message");
    });

    it("shows while a finger holds the control, which it then does not click", () => {
        const button = add_button({"data-tooltip": "Star message"});
        const on_click = vi.fn();
        button.addEventListener("click", on_click);
        pointer("pointerdown", button, "touch");
        vi.advanceTimersByTime(LONG_PRESS_MS);
        flush();
        expect(tooltip()?.textContent).toBe("Star message");
        pointer("pointerup", button, "touch");
        button.dispatchEvent(new MouseEvent("click", {bubbles: true, detail: 1}));
        vi.advanceTimersByTime(1000);
        flush();
        expect(tooltip()).toBeNull();
        expect(on_click).not.toHaveBeenCalled();
    });

    it("shows a tooltip made with create_tooltip on a long press too", () => {
        function Reaction(): JSX.Element {
            const names = create_tooltip({placement: "top"});
            return (
                <button type="button" class="reaction" {...names.anchor_props}>
                    <names.Tooltip>{() => "Iago and Zoe"}</names.Tooltip>
                </button>
            );
        }
        const container = document.createElement("div");
        document.body.append(container);
        const dispose_reaction = render(() => <Reaction />, container);
        flush();
        const button = container.querySelector(".reaction")!;
        pointer("pointerdown", button, "touch");
        vi.advanceTimersByTime(LONG_PRESS_MS);
        flush();
        expect(tooltip()?.textContent).toBe("Iago and Zoe");
        dispose_reaction();
    });

    it("leaves a long press on a message to the message's menu", () => {
        const row = document.createElement("div");
        row.className = "message-row";
        const time = document.createElement("span");
        time.dataset["tooltip"] = "Yesterday";
        row.append(time);
        document.body.append(row);
        pointer("pointerdown", time, "touch");
        vi.advanceTimersByTime(LONG_PRESS_MS);
        flush();
        expect(tooltip()).toBeNull();
    });

    it("skips a tap, empty tooltips, and controls whose menu is open", () => {
        const button = add_button({"data-tooltip": "Message actions"});
        pointer("pointerover", button, "touch");
        vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
        flush();
        expect(tooltip()).toBeNull();

        expect(tooltip_anchor(add_button({"data-tooltip": ""}))).toBeUndefined();
        button.setAttribute("aria-expanded", "true");
        // A disclosure, such as a sidebar toggle, keeps its tooltip.
        expect(tooltip_anchor(button)).toBe(button);
        button.setAttribute("aria-haspopup", "menu");
        expect(tooltip_anchor(button)).toBeUndefined();
        button.setAttribute("aria-expanded", "false");
        expect(tooltip_anchor(button.querySelector(".icon"))).toBe(button);
        expect(tooltip_anchor(null)).toBeUndefined();
    });

    it("follows a label that changes, and hides when the control goes", async () => {
        const button = add_button({"data-tooltip": "Star message"});
        pointer("pointerover", button);
        vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
        flush();
        button.dataset["tooltip"] = "Unstar message";
        await Promise.resolve();
        flush();
        expect(tooltip()?.textContent).toBe("Unstar message");

        button.remove();
        await Promise.resolve();
        flush();
        expect(tooltip()).toBeNull();
    });

    it("hides on a press until the pointer comes back", () => {
        const button = add_button({"data-tooltip": "Reply"});
        pointer("pointerover", button);
        vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
        flush();
        pointer("pointerdown", button);
        flush();
        expect(tooltip()).toBeNull();
        pointer("pointerover", button.querySelector(".icon")!);
        vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
        flush();
        expect(tooltip()).toBeNull();
    });

    it("hides when the pointer leaves the window", () => {
        const button = add_button({"data-tooltip": "Reply"});
        pointer("pointerover", button);
        vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
        flush();
        pointer("pointerout", button);
        flush();
        expect(tooltip()).toBeNull();
    });

    it("hides on a key, and waits for the move of a pointer that something came under", () => {
        install_pointer_moved(window);
        const undo = add_button({"data-tooltip": "Undo"});
        const other = add_button({"data-tooltip": "Expand compose box"});
        const send = (type: string, target: Element, x: number): void => {
            target.dispatchEvent(new PointerEvent(type, {bubbles: true, clientX: x}));
            vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
            flush();
        };
        send("pointerover", undo, 5);
        send("pointermove", undo, 5);
        expect(tooltip()?.textContent).toBe("Undo");
        document.dispatchEvent(new KeyboardEvent("keydown", {key: "j"}));
        flush();
        expect(tooltip()).toBeNull();

        send("pointerover", other, 5);
        expect(tooltip()).toBeNull();
        send("pointermove", other, 6);
        expect(tooltip()?.textContent).toBe("Expand compose box");
    });

    it("shows at once on keyboard focus, not on focus from a click", () => {
        const button = add_button({"data-tooltip": "Search", "data-tooltip-hotkey": "/"});
        const matches = vi.spyOn(button, "matches").mockReturnValue(false);
        button.focus();
        flush();
        expect(tooltip()).toBeNull();
        button.blur();
        matches.mockReturnValue(true);
        button.focus();
        flush();
        expect(tooltip()?.textContent).toBe("Search/");
        button.blur();
        flush();
        expect(tooltip()).toBeNull();
    });

    it("does not show for the control that a dialog focuses as it opens", () => {
        const back = add_button({"data-tooltip": "Back"});
        const close = add_button({"data-tooltip": "Close"});
        const dialog = document.createElement("dialog");
        dialog.append(back, close);
        document.body.append(dialog);
        dialog.open = true;
        back.focus();
        flush();
        expect(tooltip()).toBeNull();
        close.focus();
        flush();
        expect(tooltip()?.textContent).toBe("Close");
    });

    it("does not show for a control that only had the focus in passing", () => {
        const button = add_button({"data-tooltip": "Close"});
        vi.spyOn(button, "matches").mockReturnValue(true);
        button.focus();
        button.blur();
        flush();
        expect(tooltip()).toBeNull();
    });

    it("does not show on what gets the focus as it opens", () => {
        const opener = add_button({});
        const dialog = document.createElement("dialog");
        document.body.append(dialog);
        const close = add_button({"data-tooltip": "Close"});
        const copy = add_button({"data-tooltip": "Copy"});
        dialog.append(close, copy);
        for (const button of [close, copy]) {
            vi.spyOn(button, "matches").mockReturnValue(true);
        }
        const move_focus = (from: Element, to: Element): string | undefined => {
            to.dispatchEvent(new FocusEvent("focusin", {bubbles: true, relatedTarget: from}));
            flush();
            return tooltip()?.textContent;
        };
        expect(move_focus(opener, close)).toBeUndefined();
        expect(move_focus(close, copy)).toBe("Copy");
        expect(move_focus(copy, close)).toBe("Close");

        // As after a click on an empty part of the dialog.
        install_keyboard_used(document);
        close.dispatchEvent(new KeyboardEvent("keydown", {key: "Tab", bubbles: true}));
        expect(move_focus(document.body, copy)).toBe("Copy");
    });

    it("does not show on focus on a touch screen", () => {
        vi.stubGlobal("matchMedia", (query: string) => ({matches: query.includes("hover: none")}));
        const button = add_button({"data-tooltip": "Back"});
        vi.spyOn(button, "matches").mockReturnValue(true);
        button.focus();
        flush();
        expect(tooltip()).toBeNull();
    });

    it("fades out over Frosted's transition, unless motion is reduced", () => {
        const reduce = {matches: false};
        vi.stubGlobal("matchMedia", () => reduce);
        const button = add_button({"data-tooltip": "Reply"});
        pointer("pointerover", button);
        vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
        flush();
        pointer("pointerdown", button);
        flush();
        expect(tooltip()?.classList.contains("tooltip-closing")).toBe(true);
        vi.advanceTimersByTime(150);
        flush();
        expect(tooltip()).toBeNull();

        reduce.matches = true;
        const other = add_button({"data-tooltip": "Close"});
        pointer("pointerover", other);
        vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
        flush();
        pointer("pointerdown", other);
        flush();
        expect(tooltip()).toBeNull();
    });
});

it("moves along with a control that a change of the page moves", async () => {
    vi.stubGlobal("innerHeight", 700);
    const button = add_button({"data-tooltip": "Drag to reorder"});
    const rect = vi
        .spyOn(button, "getBoundingClientRect")
        .mockReturnValue(new DOMRect(300, 300, 20, 20));
    pointer("pointerover", button);
    vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
    flush();
    vi.advanceTimersByTime(0);
    const top_before = Number.parseFloat(tooltip()!.style.top);
    rect.mockReturnValue(new DOMRect(300, 340, 20, 20));
    document.body.append(document.createElement("p"));
    await Promise.resolve();
    flush();
    vi.advanceTimersByTime(0);
    expect(Number.parseFloat(tooltip()!.style.top) - top_before).toBe(40);
});

it("shows on the side that the control names", () => {
    vi.stubGlobal("innerHeight", 700);
    const side_of = (attributes: Record<string, string>): string | undefined => {
        const button = add_button({"data-tooltip": "Edit message", ...attributes});
        vi.spyOn(button, "getBoundingClientRect").mockReturnValue(new DOMRect(300, 300, 20, 20));
        pointer("pointerover", button);
        vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
        flush();
        vi.advanceTimersByTime(0);
        const side = tooltip()?.dataset["side"];
        pointer("pointerdown", button);
        vi.advanceTimersByTime(150);
        flush();
        return side;
    };
    expect(side_of({})).toBe("bottom");
    expect(side_of({"data-tooltip-placement": "top"})).toBe("top");
    expect(side_of({"data-tooltip-placement": "left"})).toBe("left");
});

describe("tooltip_hotkey_label", () => {
    it("names keys as a Mac keyboard does, as the web app", () => {
        expect(tooltip_hotkey_label("Ctrl", true)).toBe("⌘");
        expect(tooltip_hotkey_label("Alt", true)).toBe("⌥");
        expect(tooltip_hotkey_label("Enter", true)).toBe("Return");
        expect(tooltip_hotkey_label("Backspace", true)).toBe("Delete");
        expect(tooltip_hotkey_label("E", true)).toBe("E");
        expect(tooltip_hotkey_label("Ctrl", false)).toBe("Ctrl");
    });
});
