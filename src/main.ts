// The page's first script. It is small, so it can ask the server for
// the organization's data while the rest of the app loads.

import {resize_for_firefox_android_keyboard} from "./firefox_android_viewport.ts";
import {keep_view_on_reload, show_loading_error} from "./first_loading_screen.ts";
import {start_early_register} from "./state/early_register.ts";

start_early_register();
resize_for_firefox_android_keyboard(navigator.userAgent);
keep_view_on_reload();
try {
    await import("./render_app.tsx");
} catch (error) {
    show_loading_error();
    throw error;
}
