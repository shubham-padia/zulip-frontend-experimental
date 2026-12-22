// The app's first requests, which the page's first script sends while
// the rest of the app's code still loads.

import {fetch_csrf_token} from "../api/browser_session.ts";
import type {Account} from "../api/client.ts";
import type {RegisterResponse} from "../api/register.ts";
import {register} from "../api/register.ts";

export type Registration = {account: Account; response: Promise<RegisterResponse>};

let early: Promise<Registration> | undefined;

async function start_register(): Promise<Registration> {
    const account = {csrf_token: await fetch_csrf_token()};
    const response = register(account);
    // Whoever takes the registration handles its failure.
    void Promise.allSettled([response]);
    return {account, response};
}

export function start_early_register(): void {
    early = start_register();
    void Promise.allSettled([early]);
}

// The early registration, once, and otherwise a new one. Rejects when
// the CSRF token could not be fetched; a failure of the register
// request itself is in the response.
export async function take_early_register(): Promise<Registration> {
    const taken = early;
    early = undefined;
    return taken ?? start_register();
}
