import {flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";

import {use_desktop_integration} from "../../src/desktop_app/desktop_integration.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";
import {requests_of, stub_fetch_sequence, success} from "../fixtures/server_payloads.ts";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    vi.unstubAllGlobals();
    window.location.hash = "";
});

type Listener = (...args: unknown[]) => void;

// Stands in for the desktop app. emit() runs the page's listeners.
function stub_bridge(): {
    sent: unknown[][];
    emit: (event_name: string, ...args: unknown[]) => void;
    set_reply_supported: (value: boolean) => void;
} {
    const listeners = new Map<string, Listener>();
    const sent: unknown[][] = [];
    const set_reply_supported = vi.fn<(value: boolean) => void>();
    vi.stubGlobal("electron_bridge", {
        send_event(...args: unknown[]) {
            sent.push(args);
            return true;
        },
        on_event(event_name: string, listener: Listener) {
            listeners.set(event_name, listener);
        },
        set_send_notification_reply_message_supported: set_reply_supported,
    });
    return {
        sent,
        emit(event_name, ...args) {
            listeners.get(event_name)?.(...args);
        },
        set_reply_supported,
    };
}

function render_integration(state = make_app_state()): RenderedApp {
    rendered = render_with_app(
        () => {
            use_desktop_integration();
            return null;
        },
        {state},
    );
    return rendered;
}

it("does nothing in a browser, or for an element with the bridge's name", () => {
    render_integration().dispose();
    const element = document.createElement("div");
    element.id = "electron_bridge";
    vi.stubGlobal("electron_bridge", element);
    expect(() => render_integration()).not.toThrow();
});

it("tells the desktop app the unread count, and a new name or icon", () => {
    const bridge = stub_bridge();
    const {update} = render_integration();
    expect(bridge.sent).toEqual([["total_unread_count", 0]]);
    update((draft) => {
        draft.user_settings.desktop_icon_count_display = "all_messages";
        draft.unread_direct_message_count = 1;
        draft.realm.realm_name = "New name";
        draft.realm.realm_icon_url = "/user_avatars/2/realm/icon.png?version=2";
    });
    expect(bridge.sent.slice(1)).toEqual([
        ["realm_name", "New name"],
        ["realm_icon_url", "/user_avatars/2/realm/icon.png?version=2"],
        ["total_unread_count", 1],
    ]);
});

it("runs the desktop app's menu items, until the app's layout goes", () => {
    const bridge = stub_bridge();
    const {actions, dispose} = render_integration();
    bridge.emit("show-keyboard-shortcuts");
    expect(window.location.hash).toBe("#keyboard-shortcuts");
    bridge.emit("show-notification-settings");
    expect(window.location.hash).toBe("#settings/notifications");
    bridge.emit("logout");
    expect(actions.calls).toEqual([["log_out"]]);
    dispose();
    flush();
    bridge.emit("logout");
    expect(actions.calls).toEqual([["log_out"]]);
});

it("sends a reply from a notification, and opens the conversation", async () => {
    const bridge = stub_bridge();
    expect(bridge.set_reply_supported).not.toHaveBeenCalled();
    render_integration(
        make_app_state({
            messages: {
                30: make_channel_message({id: 30, stream_id: 9, topic: "lunch"}),
                31: make_direct_message({id: 31}),
            },
        }),
    );
    expect(bridge.set_reply_supported).toHaveBeenCalledWith(true);
    const fetch_mock = stub_fetch_sequence([success({id: 42}), success({id: 43})]);
    bridge.emit("send_notification_reply_message", 30, "On my way");
    await vi.waitFor(() => {
        expect(window.location.hash).toMatch(/\/topic\/lunch\/near\/30$/);
    });
    bridge.emit("send_notification_reply_message", 31, "Hi");
    await vi.waitFor(() => {
        expect(window.location.hash).toMatch(/^#narrow\/dm\/.*\/near\/31$/);
    });
    expect(requests_of(fetch_mock).map(({params}) => params)).toEqual([
        {type: "stream", to: "9", topic: "lunch", content: "On my way", read_by_sender: "true"},
        {type: "direct", to: "[8,11]", content: "Hi", read_by_sender: "true"},
    ]);
});

it("tells the desktop app when a reply could not be sent", async () => {
    const bridge = stub_bridge();
    render_integration(make_app_state({messages: {30: make_channel_message({id: 30})}}));
    stub_fetch_sequence([[400, {result: "error", msg: "Not allowed", code: "BAD_REQUEST"}]]);
    bridge.emit("send_notification_reply_message", 30, "Hi");
    bridge.emit("send_notification_reply_message", 999, "Lost");
    await vi.waitFor(() => {
        expect(bridge.sent.slice(1)).toHaveLength(2);
    });
    expect(bridge.sent.slice(1)).toEqual(
        expect.arrayContaining([
            [
                "send_notification_reply_message_failed",
                {
                    message_id: 30,
                    content: "Hi",
                    error: {message: "Not allowed", code: "BAD_REQUEST"},
                },
            ],
            [
                "send_notification_reply_message_failed",
                {
                    message_id: 999,
                    content: "Lost",
                    error: {message: "The message is no longer loaded."},
                },
            ],
        ]),
    );
    expect(window.location.hash).toBe("");
});
