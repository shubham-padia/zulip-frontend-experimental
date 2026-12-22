// The page's first script. It is small, so it can ask the server for
// the organization's data while the rest of the app loads.

import {start_early_register} from "./state/early_register.ts";

start_early_register();
await import("./render_app.tsx");
