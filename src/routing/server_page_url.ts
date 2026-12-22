import {use_app} from "../state/app_context.ts";

// The URL of a page that the Zulip server serves, such as
// "/help/read-receipts".
export function use_server_page_url(): (path: string) => string {
    const {state} = use_app();
    return (path) => new URL(path, state.realm.realm_url).href;
}
