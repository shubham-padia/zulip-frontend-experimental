import {render} from "@solidjs/web";
import {createSignal, createStore, flush} from "solid-js";
import {type Mock, afterEach, describe, expect, it, vi} from "vitest";

import type {Narrow} from "../../src/narrow_url.ts";
import {use_message_notifications} from "../../src/notifications/use_message_notifications.ts";
import {AppContext} from "../../src/state/app_context.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_fake_connection} from "../fixtures/connection.ts";
import {make_direct_message} from "../fixtures/example_message.ts";
import {make_fake_actions} from "../fixtures/fake_actions.ts";
import {type FakeNotificationApi, make_fake_notification_api} from "../fixtures/notifications.ts";
import {test_account} from "../fixtures/render_with_app.tsx";

afterEach(() => {
    vi.restoreAllMocks();
    window.location.hash = "";
});

function setup(): {
    api: FakeNotificationApi;
    listeners: Set<(message_ids: number[]) => void>;
    receive: (id: number) => void;
    mark_read: (id: number) => void;
    set_settings: (settings: Partial<AppState["user_settings"]>) => void;
    sound: {set_sound: Mock; play: Mock};
    dispose: () => void;
} {
    const [state, set_state] = createStore<AppState>(make_app_state());
    const listeners = new Set<(message_ids: number[]) => void>();
    const api = make_fake_notification_api();
    const sound = {
        set_sound: vi.fn(),
        play: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    };
    const [narrow] = createSignal<Narrow | undefined>({kind: "combined_feed"});
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    vi.spyOn(window, "focus").mockImplementation(() => undefined);
    function Notifications(): null {
        use_message_notifications({narrow, api, sound});
        return null;
    }
    const container = document.createElement("div");
    const dispose = render(
        () => (
            <AppContext
                value={{
                    state,
                    actions: make_fake_actions(),
                    account: test_account,
                    connection: make_fake_connection(),
                    on_received_messages(listener) {
                        listeners.add(listener);
                        return () => {
                            listeners.delete(listener);
                        };
                    },
                }}
            >
                <Notifications />
            </AppContext>
        ),
        container,
    );
    flush();
    function receive(id: number): void {
        set_state((draft) => {
            draft.messages[id] = make_direct_message({id, content: `<p>${id}</p>`});
            draft.unread_message_ids[id] = true;
        });
        flush();
        for (const listener of listeners) {
            listener([id]);
        }
        flush();
    }
    function mark_read(id: number): void {
        set_state((draft) => {
            Reflect.deleteProperty(draft.unread_message_ids, id);
        });
        flush();
    }
    function set_settings(settings: Partial<AppState["user_settings"]>): void {
        set_state((draft) => {
            Object.assign(draft.user_settings, settings);
        });
        flush();
    }
    return {api, listeners, receive, mark_read, set_settings, sound, dispose};
}

describe("use_message_notifications", () => {
    it("notifies about received messages", () => {
        const {api, receive, dispose} = setup();
        receive(1);
        expect(api.open().map((notification) => notification.options.body)).toEqual(["1"]);
        dispose();
    });

    it("plays the user's notification sound", () => {
        const {receive, set_settings, sound, dispose} = setup();
        expect(sound.set_sound).toHaveBeenLastCalledWith("zulip");
        receive(1);
        expect(sound.play).toHaveBeenCalledTimes(1);
        set_settings({notification_sound: "chime"});
        expect(sound.set_sound).toHaveBeenLastCalledWith("chime");
        dispose();
    });

    it("closes a notification once its message is read", () => {
        const {api, receive, mark_read, dispose} = setup();
        receive(1);
        mark_read(1);
        expect(api.open()).toEqual([]);
        // A later notification for the conversation counts afresh.
        receive(2);
        expect(api.open().map((notification) => notification.title)).toEqual([
            "King Hamlet (to you)",
        ]);
        dispose();
    });

    it("closes the notifications when the window gets focus", () => {
        const {api, receive, dispose} = setup();
        receive(1);
        window.dispatchEvent(new Event("focus"));
        expect(api.open()).toEqual([]);
        dispose();
    });

    it("opens the conversation of a clicked notification", () => {
        const {api, receive, dispose} = setup();
        receive(1);
        api.notifications[0]!.click();
        expect(window.location.hash).toBe("#narrow/dm/8,11-dm/near/1");
        dispose();
    });

    it("stops when disposed", () => {
        const {api, listeners, receive, dispose} = setup();
        receive(1);
        dispose();
        expect(listeners.size).toBe(0);
        expect(api.open()).toEqual([]);
        window.dispatchEvent(new Event("focus"));
    });
});
