import {render} from "@solidjs/web";
import {afterEach, expect, it} from "vitest";

import {set_language} from "../src/i18n.ts";
import {$t_jsx, bold} from "../src/t_jsx.tsx";

afterEach(async () => {
    await set_language("en");
});

it("translates text, and draws its tags as elements", async () => {
    await set_language("de");
    const container = document.createElement("div");
    const dispose = render(
        () =>
            $t_jsx(
                {
                    defaultMessage:
                        "<b>{name}</b> is not subscribed to this channel. They will not be notified if you mention them.",
                },
                {name: "<i>Iago</i>", b: bold},
            ),
        container,
    );
    expect(container.querySelector("strong")?.textContent).toBe("<i>Iago</i>");
    expect(container.textContent).toBe(
        "<i>Iago</i> hat diesen Kanal nicht abonniert und wird bei einer Erwähnung nicht benachrichtigt.",
    );
    dispose();
});
