// The functions Zulip's desktop app gives to the page, as in
// zulip/zulip's web/src/electron_bridge.ts (Apache-2.0).

export type BridgeNotification = {close: () => void};

export type ElectronBridge = {
    send_event: (event_name: string, ...args: unknown[]) => boolean;
    on_event: ((
        event_name: "logout" | "show-keyboard-shortcuts" | "show-notification-settings",
        listener: () => void,
    ) => void) &
        ((
            event_name: "send_notification_reply_message",
            listener: (message_id: number, reply: string) => void,
        ) => void);
    // The app can be older than any of the functions below.
    new_notification?: (
        title: string,
        options: NotificationOptions,
        dispatch: (type: string, event_init: EventInit) => boolean,
    ) => BridgeNotification;
    get_idle_on_system?: () => boolean;
    set_send_notification_reply_message_supported?: (value: boolean) => void;
};

declare global {
    // eslint-disable-next-line @typescript-eslint/consistent-type-definitions
    interface Window {
        electron_bridge?: ElectronBridge | Element;
    }
}

// The desktop app's bridge, or undefined in a browser. An element
// with this id would show up under the same name, so it is ignored.
export function get_electron_bridge(): ElectronBridge | undefined {
    const bridge = window.electron_bridge;
    return bridge instanceof Element ? undefined : bridge;
}
