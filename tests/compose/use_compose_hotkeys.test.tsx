import type {JSX} from "@solidjs/web";
import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {create_compose_errors} from "../../src/compose/compose_errors.ts";
import type {ComposeController} from "../../src/compose/compose_state.ts";
import {compose_controller} from "../../src/compose/compose_state.ts";
import {use_compose_hotkeys} from "../../src/compose/use_compose_hotkeys.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

const start = vi.fn();
const close = vi.fn();
const toggle_preview = vi.fn();
let app: RenderedApp;
let compose: ComposeController;

function ComposeKeys(): JSX.Element {
    const errors = create_compose_errors({
        recipient: () => ({kind: "dm", user_ids: [8]}),
        topic: () => "",
        content: () => "",
        is_uploading: () => false,
        get_compose_element: () => undefined,
        focus_field: vi.fn(),
    });
    use_compose_hotkeys({
        errors,
        preview: {
            is_shown: () => false,
            hide: vi.fn(),
            toggle: toggle_preview,
            handle_enter: vi.fn(),
            view: () => null,
        },
        start,
        close,
    });
    return (
        <div class="compose">
            <textarea class="compose-textarea" />
        </div>
    );
}

beforeEach(() => {
    app = render_with_app(() => <ComposeKeys />);
    compose = compose_controller(app.state);
});

afterEach(() => {
    compose.cancel();
    app.dispose();
    localStorage.clear();
    vi.clearAllMocks();
});

function open_box(content = ""): void {
    compose.start({message_type: "dm", trigger: "reply_button", user_ids: [8], content}, undefined);
    flush();
    app.container.querySelector("textarea")!.focus();
}

// Whether the key was left to the feed, which comes after the box.
function press(key: string, options: KeyboardEventInit = {}): boolean {
    const target = document.activeElement ?? document.body;
    const event = new KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
        ...options,
    });
    target.dispatchEvent(event);
    return !event.defaultPrevented;
}

describe("the closed compose box", () => {
    it("opens with c for a topic and x for a direct message", () => {
        press("c");
        press("x");
        expect(start.mock.calls.map(([options]: unknown[]) => options)).toEqual([
            expect.objectContaining({message_type: "channel", trigger: "compose_hotkey"}),
            expect.objectContaining({message_type: "dm", trigger: "compose_hotkey"}),
        ]);
    });

    it("leaves Esc and Alt+P to others", () => {
        expect(press("Escape")).toBe(true);
        press("p", {altKey: true});
        expect(close).not.toHaveBeenCalled();
        expect(toggle_preview).not.toHaveBeenCalled();
    });
});

describe("the open compose box", () => {
    it("closes with Esc, and toggles its preview with Alt+P", () => {
        open_box("Hello");
        press("Escape");
        expect(close).toHaveBeenCalledTimes(1);
        press("p", {altKey: true, code: "KeyP"});
        expect(toggle_preview).toHaveBeenCalledTimes(1);
    });

    it("stays as it is with c, once the focus left it", () => {
        open_box("Hello");
        app.container.querySelector("textarea")!.blur();
        press("c");
        expect(start).not.toHaveBeenCalled();
    });

    it("closes to move through the feed while it is empty", () => {
        open_box();
        // The feed handles the key as well.
        expect(press("ArrowUp")).toBe(true);
        expect(close).toHaveBeenCalledTimes(1);
    });

    it("keeps the arrow keys for its text", () => {
        open_box("Hello");
        press("ArrowUp");
        press("ArrowDown");
        expect(close).not.toHaveBeenCalled();
    });
});
