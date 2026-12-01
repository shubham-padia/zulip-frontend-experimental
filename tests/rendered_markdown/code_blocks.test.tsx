import {afterEach, expect, it, vi} from "vitest";

import {render_content} from "../fixtures/render_content.tsx";

afterEach(() => {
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
    expect(button.parentElement!.classList.contains("codehilite")).toBe(true);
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
