import {createContext, useContext} from "solid-js";

import type {Account, AppActions, AppState} from "./types.ts";

export type AppContextValue = {
    // A Solid store. Components read it; only the data layer writes.
    state: AppState;
    actions: AppActions;
    // For the settings overlay, whose many requests are not actions.
    account: Account;
    // Calls the listener with the ids of the messages that each poll
    // of the event queue added or edited, once the state has them,
    // for notifications. Returns a function that stops.
    on_received_messages: (listener: (message_ids: number[]) => void) => () => void;
};

export const AppContext = createContext<AppContextValue>();

export function use_app(): AppContextValue {
    return useContext(AppContext);
}
