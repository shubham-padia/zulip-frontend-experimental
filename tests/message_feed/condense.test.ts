// @vitest-environment jsdom

import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {close_login_prompt, login_prompt} from "../../src/login/login_prompt.ts";
import {
    create_message_condense,
    height_cutoff,
    message_condense,
    message_length,
} from "../../src/message_feed/condense.ts";
import type {MessageCondense} from "../../src/message_feed/condense.ts";
import type {Message} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_fake_actions} from "../fixtures/fake_actions.ts";
import {install_fake_layout, report_resize} from "../fixtures/fake_layout.ts";

// jsdom's window is 768px tall: a message is long past 525px, or
// past 588px if it was unread when shown.
const SHORT = 100;
const MEDIUM = 550;
const TALL = 1000;

beforeEach(() => {
    install_fake_layout();
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

function setup(
    unread_ids: number[] = [],
    is_spectator = false,
): {
    condense: MessageCondense;
    actions: ReturnType<typeof make_fake_actions>;
} {
    const state = make_app_state({
        is_spectator,
        unread_message_ids: Object.fromEntries(unread_ids.map((id) => [id, true])),
    });
    const actions = make_fake_actions();
    return {condense: create_message_condense({state, actions}), actions};
}

// Shows a message's content at a height, as a row of the feed would.
async function show(
    condense: MessageCondense,
    message: Message,
    height: number,
    narrow = "topic:9:lunch",
): Promise<{element: HTMLElement; stop: () => void}> {
    const element = document.createElement("div");
    element.classList.add("message-length-inner");
    const stop = condense.observe(element, message, narrow);
    // After the observer's first report.
    await Promise.resolve();
    await resize(element, height);
    return {element, stop};
}

// Reports a new height, which applies at the next frame.
async function resize(element: Element, height: number): Promise<void> {
    report_resize(element, height);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    flush();
}

async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
    flush();
}

describe("height_cutoff", () => {
    it("allows unread messages most of the screen, and others two thirds", () => {
        expect(
            height_cutoff({viewport_height: 1200, font_size: 15, unread_when_shown: false}),
        ).toBe(780);
        expect(height_cutoff({viewport_height: 1200, font_size: 15, unread_when_shown: true})).toBe(
            1020,
        );
    });

    it("never cuts below 35 lines of text", () => {
        expect(height_cutoff({viewport_height: 300, font_size: 15, unread_when_shown: false})).toBe(
            525,
        );
        expect(height_cutoff({viewport_height: 300, font_size: 15, unread_when_shown: true})).toBe(
            525,
        );
    });
});

describe("message_length", () => {
    it("puts collapsing first, and the user's choice only for long messages", () => {
        expect(message_length({collapsed: true, long: true, condensed: false})).toBe("collapsed");
        expect(message_length({collapsed: false, long: false, condensed: true})).toBe("full");
        expect(message_length({collapsed: false, long: true, condensed: undefined})).toBe(
            "condensed",
        );
        expect(message_length({collapsed: false, long: true, condensed: true})).toBe("condensed");
        expect(message_length({collapsed: false, long: true, condensed: false})).toBe("expanded");
    });
});

describe("create_message_condense", () => {
    it("condenses a message once it grows past the cutoff", async () => {
        const {condense} = setup();
        const message = make_channel_message({id: 1});
        expect(condense.length(message)).toBe("full");
        const {element} = await show(condense, message, SHORT);
        expect(condense.length(message)).toBe("full");
        await resize(element, TALL);
        expect(condense.length(message)).toBe("condensed");
        await resize(element, SHORT);
        expect(condense.length(message)).toBe("full");
    });

    it("asks a spectator to log in to collapse a message", () => {
        const {condense, actions} = setup([], true);
        const message = make_channel_message({id: 1});
        condense.toggle_collapse(message);
        flush();
        expect(login_prompt()).toEqual({});
        close_login_prompt();
        expect(actions.calls).toEqual([]);
        expect(condense.length(message)).toBe("full");
    });

    it("follows the window's height", async () => {
        const {condense} = setup();
        const message = make_channel_message({id: 1});
        await show(condense, message, 700);
        expect(condense.length(message)).toBe("condensed");
        vi.spyOn(window, "innerHeight", "get").mockReturnValue(1200);
        window.dispatchEvent(new Event("resize"));
        flush();
        expect(condense.length(message)).toBe("full");
    });

    it("notices a height that changed while no message was shown", async () => {
        const {condense} = setup();
        const message = make_channel_message({id: 1});
        const {stop} = await show(condense, message, 700);
        stop();
        vi.spyOn(window, "innerHeight", "get").mockReturnValue(1200);
        await show(condense, message, 700);
        expect(condense.length(message)).toBe("full");
    });

    it("gives messages unread when shown more room, until the narrow changes", async () => {
        const {condense} = setup([2]);
        const read = make_channel_message({id: 1});
        const unread = make_channel_message({id: 2});
        await show(condense, read, MEDIUM);
        const {stop} = await show(condense, unread, MEDIUM);
        expect(condense.length(read)).toBe("condensed");
        expect(condense.length(unread)).toBe("full");
        // Shown again in the same narrow, it keeps the higher cutoff.
        stop();
        await show(condense, unread, MEDIUM);
        expect(condense.length(unread)).toBe("full");
        await show(condense, read, MEDIUM, "channel:9");
        expect(condense.length(unread)).toBe("condensed");
    });

    it("keeps the user's choice when the row is shown again", async () => {
        const {condense} = setup();
        const message = make_channel_message({id: 1});
        const {stop} = await show(condense, message, TALL);
        condense.expand(message);
        flush();
        expect(condense.length(message)).toBe("expanded");
        stop();
        await show(condense, message, TALL);
        expect(condense.length(message)).toBe("expanded");
        condense.condense(message);
        flush();
        expect(condense.length(message)).toBe("condensed");
    });

    it("leaves a short message in full, whatever the user chose", async () => {
        const {condense} = setup();
        const message = make_channel_message({id: 1});
        const {element} = await show(condense, message, TALL);
        condense.expand(message);
        await resize(element, SHORT);
        expect(condense.length(message)).toBe("full");
        condense.expand(message);
        flush();
        await resize(element, TALL);
        expect(condense.length(message)).toBe("expanded");
    });

    it("uncollapses a collapsed message on Show more", async () => {
        const {condense, actions} = setup();
        condense.expand(make_channel_message({id: 1, is_collapsed: true}));
        await settle();
        expect(actions.calls).toEqual([["set_collapsed", 1, false]]);
    });

    it("toggles as Zulip's - key does", async () => {
        const {condense, actions} = setup();
        const message = make_channel_message({id: 1});
        await show(condense, message, TALL);
        // Condensed: shows in full.
        condense.toggle_collapse(message);
        flush();
        expect(condense.length(message)).toBe("expanded");
        // In full: collapses.
        condense.toggle_collapse(message);
        await settle();
        expect(actions.calls).toEqual([["set_collapsed", 1, true]]);
        // Collapsed: uncollapses, condensed again.
        condense.toggle_collapse({...message, is_collapsed: true});
        await settle();
        expect(actions.calls.at(-1)).toEqual(["set_collapsed", 1, false]);
        expect(condense.length(message)).toBe("condensed");
    });

    it("collapses a short message, and uncollapses it in full", async () => {
        const {condense, actions} = setup();
        const message = make_channel_message({id: 1});
        await show(condense, message, SHORT);
        condense.toggle_collapse(message);
        condense.toggle_collapse({...message, is_collapsed: true});
        await settle();
        expect(actions.calls).toEqual([
            ["set_collapsed", 1, true],
            ["set_collapsed", 1, false],
        ]);
        expect(condense.length(message)).toBe("full");
    });

    it("does not collapse /me messages or unconfirmed ones", async () => {
        const {condense, actions} = setup();
        condense.toggle_collapse(make_channel_message({id: 1, is_me_message: true}));
        condense.toggle_collapse(make_channel_message({id: 2, is_local_echo: true}));
        await settle();
        expect(actions.calls).toEqual([]);
    });

    it("shows the message as it was when the request fails", async () => {
        const state = make_app_state();
        const actions = {
            ...make_fake_actions(),
            async set_collapsed(): Promise<void> {
                await Promise.resolve();
                throw new Error("offline");
            },
        };
        const condense = create_message_condense({state, actions});
        condense.toggle_collapse(make_channel_message({id: 1}));
        await settle();
        expect(condense.length(make_channel_message({id: 1}))).toBe("full");
    });

    it("tells its listeners when the user changes how a message shows", async () => {
        const {condense} = setup();
        const changed: number[] = [];
        const stop_listening = condense.on_user_change((message_id) => {
            changed.push(message_id);
        });
        const message = make_channel_message({id: 1});
        await show(condense, message, TALL);
        const short_message = make_channel_message({id: 2});
        await show(condense, short_message, SHORT);
        // Changes nothing: the message shows in full.
        condense.expand(short_message);
        condense.expand(message);
        flush();
        condense.condense(message);
        flush();
        // Changes nothing: the message is condensed.
        condense.condense(message);
        condense.toggle_collapse(message);
        condense.expand(make_channel_message({id: 3, is_collapsed: true}));
        condense.toggle_collapse(make_channel_message({id: 4, is_me_message: true}));
        expect(changed).toEqual([1, 1, 1, 3]);
        stop_listening();
        condense.toggle_collapse(message);
        expect(changed).toEqual([1, 1, 1, 3]);
    });

    it("shows a message in full once the user opens a quote in it", async () => {
        const {condense} = setup();
        const changed: [number, Element | undefined][] = [];
        condense.on_user_change((message_id, still) => {
            changed.push([message_id, still]);
        });
        const line = document.createElement("p");
        const message = make_channel_message({id: 1});
        await show(condense, message, SHORT);
        condense.toggle_quote(message, line);
        await show(condense, message, TALL);
        expect(condense.length(message)).toBe("expanded");
        expect(changed).toEqual([[1, line]]);

        // A quote in a message that is cut off changes nothing.
        condense.condense(message);
        flush();
        condense.toggle_quote(message, line);
        flush();
        expect(condense.length(message)).toBe("condensed");
        expect(changed).toEqual([
            [1, line],
            [1, undefined],
        ]);
    });

    it("measures nothing without ResizeObserver", () => {
        vi.unstubAllGlobals();
        vi.stubGlobal("ResizeObserver", undefined);
        const {condense} = setup();
        const message = make_channel_message({id: 1});
        const stop = condense.observe(document.createElement("div"), message, "");
        stop();
        expect(condense.length(message)).toBe("full");
    });

    it("stops following the window once no row is shown", async () => {
        const {condense} = setup();
        const remove = vi.spyOn(window, "removeEventListener");
        const message = make_channel_message({id: 1});
        const first = await show(condense, message, TALL);
        const second = await show(condense, make_channel_message({id: 2}), TALL);
        first.stop();
        expect(remove).not.toHaveBeenCalledWith("resize", expect.any(Function));
        second.stop();
        expect(remove).toHaveBeenCalledWith("resize", expect.any(Function));
    });
});

describe("message_condense", () => {
    it("is shared by everything that shows a session's messages", () => {
        const state = make_app_state();
        const actions = make_fake_actions();
        expect(message_condense({state, actions})).toBe(message_condense({state, actions}));
        expect(message_condense({state: make_app_state(), actions})).not.toBe(
            message_condense({state, actions}),
        );
    });
});
