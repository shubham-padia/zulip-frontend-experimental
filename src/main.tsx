import "source-code-pro/source-code-pro.css";
import "source-sans/source-sans-3VF.css";
import "./styles/app_variables.css";
import "./styles/base.css";

import {render} from "@solidjs/web";

import {App} from "./app.tsx";

const root = document.querySelector("#app");
if (root === null) {
    throw new Error("index.html has no #app element");
}
render(() => <App />, root);
