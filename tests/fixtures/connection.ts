// A connection whose status the test sets, as the event loop would.

import {createSignal} from "solid-js";

import type {Connection} from "../../src/state/app_context.ts";
import type {ConnectionStatus} from "../../src/state/event_loop.ts";

export type FakeConnection = Connection & {
    set_status: (status: ConnectionStatus) => void;
    set_reload_pending: (pending: boolean) => void;
    retries: number;
    reloads: number;
};

export function make_fake_connection(): FakeConnection {
    const [status, set_status] = createSignal<ConnectionStatus>({kind: "connected"});
    const [reload_pending, set_reload_pending] = createSignal(false);
    const connection: FakeConnection = {
        status,
        reload_pending,
        set_status,
        set_reload_pending,
        retries: 0,
        reloads: 0,
        retry_now() {
            connection.retries += 1;
        },
        reload() {
            connection.reloads += 1;
        },
    };
    return connection;
}
