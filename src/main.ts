// The page's first script. It is small, so it can ask the server for
// the organization's data while the rest of the app loads.

import {start_early_register} from "./state/early_register.ts";
import {load_account} from "./storage/account_storage.ts";

const account = load_account();
if (account !== undefined) {
    start_early_register(account);
}
await import("./render_app.tsx");
