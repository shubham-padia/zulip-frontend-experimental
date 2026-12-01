import {createContext, useContext} from "solid-js";

import type {Account, AppActions, AppState} from "./types.ts";

export type AppContextValue = {
    // A Solid store. Components read it; only the data layer writes.
    state: AppState;
    actions: AppActions;
    // For the settings overlay, whose many requests are not actions.
    account: Account;
};

export const AppContext = createContext<AppContextValue>();

export function use_app(): AppContextValue {
    return useContext(AppContext);
}
