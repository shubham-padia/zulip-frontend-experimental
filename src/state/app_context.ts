import type {Accessor} from "solid-js";
import {createContext, useContext} from "solid-js";

import type {ConnectionStatus} from "./event_loop.ts";
import type {AppActions, AppState} from "./types.ts";

// The session's link to the server's event queue.
export type Connection = {
    status: Accessor<ConnectionStatus>;
    // Polls for events now, rather than after the retry delay.
    retry_now: () => void;
    // Whether the server was upgraded, so that the client should
    // reload its state, once the user is idle.
    reload_pending: Accessor<boolean>;
    // Registers a new event queue, and loads the state again.
    reload: () => void;
};

export type AppContextValue = {
    // A Solid store. Components read it; only the data layer writes.
    state: AppState;
    actions: AppActions;
    connection: Connection;
};

export const AppContext = createContext<AppContextValue>();

export function use_app(): AppContextValue {
    return useContext(AppContext);
}
