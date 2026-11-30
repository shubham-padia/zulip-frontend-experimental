import {zulip_server_url} from "./zulip_api.ts";

// Fails early, with a hint, when the Zulip server the tests run
// against is not running.
export default async function global_setup(): Promise<void> {
    try {
        await fetch(new URL("/api/v1/server_settings", zulip_server_url));
    } catch (error) {
        throw new Error(
            `Could not reach the Zulip server at ${zulip_server_url}. ` +
                "Start it with `tools/dev-server start`.",
            {cause: error},
        );
    }
}
