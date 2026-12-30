// The emoji data for components, loaded once per server and kept
// current with the organization's custom emoji.

import type {Accessor} from "solid-js";
import {createEffect, createMemo, createSignal} from "solid-js";

import type {AppState} from "../state/types.ts";

import type {EmojiData, ServerEmojiData} from "./emoji_data.ts";
import {build_emoji_data, fetch_server_emoji_data} from "./emoji_data.ts";

// The server's data changes only with a server upgrade, which changes
// the URL, so one request per URL serves the whole session.
const server_data_by_url = new Map<string, Promise<ServerEmojiData>>();
const loaded_server_data_by_url = new Map<string, ServerEmojiData>();

// The server's data, if it has loaded, for code that cannot wait,
// such as a local echo.
export function get_loaded_server_emoji_data(url: string): ServerEmojiData | undefined {
    return loaded_server_data_by_url.get(url);
}

export async function load_server_emoji_data(url: string): Promise<ServerEmojiData> {
    let request = server_data_by_url.get(url);
    if (request === undefined) {
        request = fetch_server_emoji_data(url);
        server_data_by_url.set(url, request);
    }
    try {
        const data = await request;
        loaded_server_data_by_url.set(url, data);
        return data;
    } catch (error) {
        // A later use tries again.
        server_data_by_url.delete(url);
        throw error;
    }
}

// The server's data alone. Undefined until it arrives, or if it failed
// to, or while it is not wanted yet.
export function use_server_emoji_data(
    state: Pick<AppState, "realm">,
    is_wanted: Accessor<boolean> = () => true,
): Accessor<ServerEmojiData | undefined> {
    const [server_data, set_server_data] = createSignal<ServerEmojiData | undefined>(undefined);
    createEffect(
        () => (is_wanted() ? state.realm.server_emoji_data_url : undefined),
        (url) => {
            if (url === undefined) {
                return undefined;
            }
            let current = true;
            void (async () => {
                try {
                    const data = await load_server_emoji_data(url);
                    if (current) {
                        set_server_data(data);
                    }
                } catch {
                    // What needs the data does without, rather than
                    // guess the emoji.
                }
            })();
            return () => {
                current = false;
            };
        },
    );
    return server_data;
}

// As the server's data, with the custom emoji.
export function use_emoji_data(
    state: Pick<AppState, "realm" | "realm_emoji">,
    is_wanted?: Accessor<boolean>,
): Accessor<EmojiData | undefined> {
    const server_data = use_server_emoji_data(state, is_wanted);
    return createMemo(() => {
        const data = server_data();
        return data === undefined ? undefined : build_emoji_data(data, state.realm_emoji);
    });
}
