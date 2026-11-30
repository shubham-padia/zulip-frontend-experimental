import {render} from "@solidjs/web";

import {App} from "./app.tsx";

const root = document.querySelector("#app");
if (root === null) {
    throw new Error("index.html has no #app element");
}
render(() => <App />, root);
