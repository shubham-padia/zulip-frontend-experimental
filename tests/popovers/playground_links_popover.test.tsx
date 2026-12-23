import {flush} from "solid-js";
import {afterEach, beforeEach, expect, it} from "vitest";

import {PopoverLayer} from "../../src/popovers/popover_layer.tsx";
import {close_popover} from "../../src/popovers/popover_state.ts";
import {RenderedContent} from "../../src/rendered_markdown/rendered_content.tsx";
import {use_app} from "../../src/state/app_context.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {is_popover_open, stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_popover_api();
});

afterEach(() => {
    close_popover();
    rendered?.dispose();
    rendered = undefined;
    document.body.replaceChildren();
});

function mount(): RenderedApp {
    const state = make_app_state();
    state.settings_data = {
        realm_playgrounds: [
            {
                id: 2,
                name: "Python tutor",
                pygments_language: "Python",
                url_template: "https://pythontutor.com/visualize.html#code={code}",
            },
            {
                id: 3,
                name: "Python sandbox",
                pygments_language: "Python",
                url_template: "https://sandbox.example.com/run{?code}",
            },
        ],
    };
    state.messages = {
        1: make_channel_message({
            id: 1,
            content:
                '<div class="codehilite" data-code-language="Python"><pre><span></span><code>x = 1\n</code></pre></div>',
        }),
    };
    function Content(): ReturnType<typeof RenderedContent> {
        const app = use_app();
        return <RenderedContent message={app.state.messages[1]!} />;
    }
    rendered = render_with_app(
        () => (
            <>
                <Content />
                <PopoverLayer />
            </>
        ),
        {state},
    );
    flush();
    return rendered;
}

it("lists a code block's playgrounds as links that open in a new tab", () => {
    const app = mount();
    const button = app.container.querySelector<HTMLButtonElement>(".playground-link-button")!;
    expect(button.getAttribute("aria-expanded")).toBe("false");
    button.click();
    flush();
    const popover = app.container.querySelector<HTMLElement>(".playground-links-popover")!;
    expect(is_popover_open(popover)).toBe(true);
    expect(popover.getAttribute("role")).toBe("menu");
    expect(popover.getAttribute("aria-label")).toBe("View in playground");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    const links = [...popover.querySelectorAll<HTMLAnchorElement>(".playground-link")];
    expect(links.map((link) => link.textContent)).toEqual([
        "View in Python tutor",
        "View in Python sandbox",
    ]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
        "https://pythontutor.com/visualize.html#code=x%20%3D%201%0A",
        "https://sandbox.example.com/run?code=x%20%3D%201%0A",
    ]);
    for (const link of links) {
        expect(link.target).toBe("_blank");
        expect(link.rel).toBe("noopener noreferrer");
        expect(link.getAttribute("role")).toBe("menuitem");
    }
    // The first link takes focus, for the keyboard.
    expect(document.activeElement).toBe(links[0]);

    // Choosing a playground closes the menu.
    links[1]!.addEventListener("click", (event) => {
        event.preventDefault();
    });
    links[1]!.click();
    flush();
    expect(app.container.querySelector(".playground-links-popover")).toBeNull();
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button);
});

it("closes on Escape", () => {
    const app = mount();
    const button = app.container.querySelector<HTMLButtonElement>(".playground-link-button")!;
    button.click();
    flush();
    const popover = app.container.querySelector<HTMLElement>(".playground-links-popover")!;
    popover.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}));
    flush();
    expect(app.container.querySelector(".playground-links-popover")).toBeNull();
    expect(button.getAttribute("aria-expanded")).toBe("false");
});
