import {render} from "@solidjs/web";
import {expect, it} from "vitest";

import {App} from "../src/app.tsx";

it("renders the app root", () => {
    const container = document.createElement("div");
    const dispose = render(() => <App />, container);
    expect(container.querySelector(".app")).not.toBeNull();
    dispose();
});
