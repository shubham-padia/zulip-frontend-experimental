import "@fontsource-variable/inter";
import "@fontsource-variable/source-sans-3/wght.css";
import "@fontsource-variable/source-sans-3/wght-italic.css";
import "source-code-pro/source-code-pro.css";
import "./styles/app_variables.css";
import "./styles/base.css";

import {render} from "@solidjs/web";

import {App} from "./app.tsx";
// After the app's styles, so that the print rules win over them.
import "./styles/high_contrast.css";
import "./styles/print.css";
import {install_dialog_focus_trap} from "./focus_trap.ts";
import {set_language} from "./i18n.ts";
import {install_input_method_keys} from "./input_method_keys.ts";
import {install_keyboard_used} from "./keyboard_used.ts";
import {install_mouse_drag} from "./mouse_drag.ts";
import {page_ready} from "./page_ready.ts";
import {install_pointer_moved} from "./pointer_moved.ts";
import {install_quote_copying} from "./rendered_markdown/quotes.ts";
import {install_steady_moves} from "./steady_moves.ts";
import {signed_out_language} from "./storage/spectator_settings_storage.ts";

// Until the user's own setting is known.
await set_language(signed_out_language());
await page_ready();
const root = document.querySelector("#app");
if (root === null) {
    throw new Error("index.html has no #app element");
}
install_input_method_keys(window);
install_dialog_focus_trap(document);
install_mouse_drag(document);
install_quote_copying(document);
install_keyboard_used(document);
install_pointer_moved(window);
install_steady_moves(window);
root.replaceChildren();
render(() => <App />, root);
