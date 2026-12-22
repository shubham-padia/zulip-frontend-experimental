// The app's first request, which the page's first script sends while
// the rest of the app's code still loads.

import type {RegisterResponse} from "../api/register.ts";
import {register} from "../api/register.ts";

import type {Account} from "./types.ts";

let early: {account: Account; response: Promise<RegisterResponse>} | undefined;

export function start_early_register(account: Account): void {
    const response = register(account);
    early = {account, response};
    // Whoever takes the response handles its failure.
    void Promise.allSettled([response]);
}

// The response of the early request, once, if it is for this
// account, and otherwise that of a new request.
export async function take_early_register(account: Account): Promise<RegisterResponse> {
    const taken = early;
    early = undefined;
    return taken?.account.email === account.email && taken.account.api_key === account.api_key
        ? taken.response
        : register(account);
}
