import type {AppContextValue} from "./app_context.ts";
import type {Account} from "./types.ts";

export type Session = {
    context: AppContextValue;
    // Stops the event loop and pending requests.
    stop: () => void;
};

export type SessionOptions = {
    // Called when the session can no longer continue, such as when
    // the API key stops working or the user logs out.
    on_end: (reason: "log_out" | "unauthorized") => void;
};

// Registers an event queue, builds the state from the response, and
// starts applying events.
export async function start_session(account: Account, options: SessionOptions): Promise<Session> {
    await Promise.resolve();
    throw new Error(`start_session is not implemented yet: ${account.email}, ${typeof options}`);
}
