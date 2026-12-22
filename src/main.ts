// The page's first script. It is small, so it can ask the server for
// the organization's data while the rest of the app loads.

import {resize_for_firefox_android_keyboard} from "./firefox_android_viewport.ts";
import {start_early_register} from "./state/early_register.ts";

start_early_register();
resize_for_firefox_android_keyboard(navigator.userAgent);
await import("./render_app.tsx");
