import "@fontsource-variable/inter";
import "@fontsource-variable/inter/wght-italic.css";
import "./styles/app_variables.css";
import "./styles/base.css";

import {render} from "@solidjs/web";

import {App} from "./app.tsx";

const root = document.querySelector("#app");
if (root === null) {
    throw new Error("index.html has no #app element");
}
render(() => <App />, root);
