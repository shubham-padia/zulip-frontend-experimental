import {flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";

import {paste_context, paste_handler_converter} from "../../src/compose/compose_paste.ts";
import {close_popover, open_popover} from "../../src/popovers/popover_state.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {render_content} from "../fixtures/render_content.tsx";

afterEach(() => {
    close_popover();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});

// As the server renders a fenced code block.
const CODE_BLOCK =
    '<div class="codehilite" data-code-language="Python"><pre><span></span><code><span class="k">def</span> <span class="nf">f</span><span class="p">():</span>\n    <span class="k">pass</span>\n</code></pre></div>';

it("copies a code block with its copy button", async () => {
    vi.useFakeTimers();
    const write_text = vi.fn(async (_text: string) => {
        await Promise.resolve();
    });
    vi.stubGlobal("navigator", {...navigator, clipboard: {writeText: write_text}});
    const app = render_content(CODE_BLOCK);
    const button = app.container.querySelector<HTMLButtonElement>(".copy-code-button")!;
    const header = button.closest<HTMLElement>(".codehilite > .code-block-header")!;
    // The language shows, but is no text that copying would include.
    expect(header.dataset["language"]).toBe("Python");
    expect(header.textContent).toBe("");
    expect(button.getAttribute("aria-label")).toBe("Copy code");
    // The code itself stays as the server sent it.
    expect(app.container.querySelector("code")!.textContent).toBe("def f():\n    pass\n");

    button.querySelector("svg")!.dispatchEvent(new MouseEvent("click", {bubbles: true}));
    await vi.advanceTimersByTimeAsync(0);
    expect(write_text).toHaveBeenCalledWith("def f():\n    pass\n");
    expect(button.classList.contains("copy-code-button-copied")).toBe(true);
    expect(button.getAttribute("aria-label")).toBe("Copied!");

    await vi.advanceTimersByTimeAsync(1500);
    expect(button.classList.contains("copy-code-button-copied")).toBe(false);
    expect(button.getAttribute("aria-label")).toBe("Copy code");
    vi.unstubAllGlobals();
    app.dispose();
});

it("keeps the language of code that is copied and pasted", () => {
    const app = render_content(CODE_BLOCK);
    const block = app.container.querySelector(".codehilite")!;
    expect(paste_handler_converter(block.outerHTML, paste_context(make_app_state()))).toBe(
        "```Python\ndef f():\n    pass\n```",
    );
    app.dispose();
});

it("shows nothing copied when the clipboard refuses", async () => {
    const write_text = vi.fn(async () => {
        await Promise.resolve();
        throw new DOMException("denied", "NotAllowedError");
    });
    vi.stubGlobal("navigator", {...navigator, clipboard: {writeText: write_text}});
    const app = render_content(CODE_BLOCK);
    const button = app.container.querySelector<HTMLButtonElement>(".copy-code-button")!;
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(write_text).toHaveBeenCalled();
    expect(button.classList.contains("copy-code-button-copied")).toBe(false);
    vi.unstubAllGlobals();
    app.dispose();
});

it("adds no copy button to inline code", () => {
    const app = render_content("<p><code>x = 1</code></p>");
    expect(app.container.querySelector(".copy-code-button")).toBeNull();
    app.dispose();
});

const rust_playground = {
    id: 1,
    name: "Rust playground",
    pygments_language: "Rust",
    url_template: "https://play.rust-lang.org/?edition=2021{&code}",
};
const python_playground = {
    id: 2,
    name: "Python tutor",
    pygments_language: "Python",
    url_template: "https://pythontutor.com/visualize.html#code={code}",
};
const python_sandbox = {
    id: 3,
    name: "Python sandbox",
    pygments_language: "Python",
    url_template: "https://sandbox.example.com/run{?code}",
};

function playground_button(container: Element): HTMLButtonElement | null {
    return container.querySelector<HTMLButtonElement>(".playground-link-button");
}

it("opens a code block in its language's playground", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const state = make_app_state();
    state.settings_data = {realm_playgrounds: [rust_playground, python_playground]};
    const app = render_content(CODE_BLOCK, {state});
    flush();
    const button = playground_button(app.container)!;
    // After the copy button, as in Zulip.
    expect(button.previousElementSibling!.classList.contains("copy-code-button")).toBe(true);
    expect(button.getAttribute("aria-label")).toBe("View in Python tutor");
    expect(button.dataset["tooltip"]).toBe("View in Python tutor");
    expect(button.hasAttribute("aria-haspopup")).toBe(false);

    button.querySelector("svg")!.dispatchEvent(new MouseEvent("click", {bubbles: true}));
    expect(open).toHaveBeenCalledWith(
        "https://pythontutor.com/visualize.html#code=def%20f%28%29%3A%0A%20%20%20%20pass%0A",
        "_blank",
        "noopener,noreferrer",
    );
    expect(open_popover()).toBeUndefined();
    app.dispose();
});

it("offers a menu of the playgrounds when the language has several", () => {
    const state = make_app_state();
    state.settings_data = {realm_playgrounds: [python_playground, python_sandbox]};
    const app = render_content(CODE_BLOCK, {state});
    flush();
    const button = playground_button(app.container)!;
    expect(button.getAttribute("aria-label")).toBe("View in playground");
    expect(button.getAttribute("aria-haspopup")).toBe("menu");

    button.click();
    flush();
    expect(open_popover()).toMatchObject({
        kind: "playground_links",
        anchor: button,
        links: [
            {
                id: 2,
                name: "Python tutor",
                url: "https://pythontutor.com/visualize.html#code=def%20f%28%29%3A%0A%20%20%20%20pass%0A",
            },
            {
                id: 3,
                name: "Python sandbox",
                url: "https://sandbox.example.com/run?code=def%20f%28%29%3A%0A%20%20%20%20pass%0A",
            },
        ],
    });
    button.click();
    flush();
    expect(open_popover()).toBeUndefined();
    app.dispose();
});

it("follows the organization's playgrounds as they change", () => {
    const app = render_content(
        `${CODE_BLOCK}<div class="codehilite"><pre><code>plain</code></pre></div>`,
    );
    flush();
    expect(playground_button(app.container)).toBeNull();

    app.update((draft) => {
        draft.settings_data["realm_playgrounds"] = [python_playground];
    });
    flush();
    const blocks = app.container.querySelectorAll(".codehilite");
    expect(blocks[0]!.querySelectorAll(".playground-link-button")).toHaveLength(1);
    expect(blocks[0]!.classList.contains("codehilite-with-playground")).toBe(true);
    expect(playground_button(blocks[1]!)).toBeNull();

    app.update((draft) => {
        draft.settings_data["realm_playgrounds"] = [python_playground, python_sandbox];
    });
    flush();
    expect(blocks[0]!.querySelectorAll(".playground-link-button")).toHaveLength(1);
    expect(playground_button(app.container)!.getAttribute("aria-label")).toBe("View in playground");

    app.update((draft) => {
        draft.settings_data["realm_playgrounds"] = [rust_playground];
    });
    flush();
    expect(playground_button(app.container)).toBeNull();
    expect(blocks[0]!.classList.contains("codehilite-with-playground")).toBe(false);
    app.dispose();
});

it("does nothing for a playground button whose language lost its playgrounds", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const state = make_app_state();
    state.settings_data = {realm_playgrounds: [python_playground]};
    const app = render_content(CODE_BLOCK, {state});
    flush();
    const button = playground_button(app.container)!;
    app.container.querySelector(".codehilite")!.setAttribute("data-code-language", "Rust");
    button.click();
    expect(open).not.toHaveBeenCalled();
    expect(open_popover()).toBeUndefined();
    app.dispose();
});
