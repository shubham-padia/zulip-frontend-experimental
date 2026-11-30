// Keeps the logged-in account across reloads. localStorage is scoped
// to the origin, and the client is served from the Zulip server's
// own origin, so each server keeps its own account.

import * as z from "zod/mini";

import type {Account} from "../state/types.ts";

// Namespaced, since the Zulip web app may share this origin's
// localStorage.
export const ACCOUNT_STORAGE_KEY = "zulip_new_frontend.account";

const account_schema = z.object({
    email: z.string().check(z.minLength(1)),
    api_key: z.string().check(z.minLength(1)),
});

function parse_json(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

// Returns undefined when no account is stored, or when what is stored
// is not a valid account, which is then cleared.
export function load_account(): Account | undefined {
    let text: string | null;
    try {
        text = localStorage.getItem(ACCOUNT_STORAGE_KEY);
    } catch {
        // Storage can be blocked by the browser's privacy settings.
        return undefined;
    }
    if (text === null) {
        return undefined;
    }
    const result = account_schema.safeParse(parse_json(text));
    if (!result.success) {
        clear_account();
        return undefined;
    }
    return {email: result.data.email, api_key: result.data.api_key};
}

// When storage is blocked, the user stays logged in until they
// reload.
export function save_account(account: Account): void {
    try {
        localStorage.setItem(
            ACCOUNT_STORAGE_KEY,
            JSON.stringify({email: account.email, api_key: account.api_key}),
        );
    } catch {
        // Nothing more to do; see above.
    }
}

export function clear_account(): void {
    try {
        localStorage.removeItem(ACCOUNT_STORAGE_KEY);
    } catch {
        // Storage that is blocked holds no account.
    }
}
