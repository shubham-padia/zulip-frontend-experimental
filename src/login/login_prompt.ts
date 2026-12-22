// Whether to show the dialog that asks a spectator to log in, as
// zulip/zulip's web/src/spectators.ts (Apache-2.0). It opens for what
// needs an account but shows to everyone, such as the button to star
// a message.

import type {Accessor} from "solid-js";
import {createSignal} from "solid-js";

import type {AppState} from "../state/types.ts";

export type LoginPrompt = {
    // Where the user wanted to go, which opens after they log in.
    hash?: string;
    // Whether it is a conversation that not everyone may read.
    is_private_conversation?: boolean;
};

const [prompt, set_prompt] = createSignal<LoginPrompt | undefined>(undefined);

export const login_prompt: Accessor<LoginPrompt | undefined> = prompt;

export function open_login_prompt(options: LoginPrompt = {}): void {
    set_prompt(options);
}

export function close_login_prompt(): void {
    set_prompt(undefined);
}

// For actions that need an account: whether nobody is signed in, and
// the dialog opened instead.
export function asked_to_log_in(state: Pick<AppState, "is_spectator">): boolean {
    if (!state.is_spectator) {
        return false;
    }
    open_login_prompt();
    return true;
}
