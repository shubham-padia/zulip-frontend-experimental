import type katex from "katex";
import {createSignal, flush} from "solid-js";
import {expect, it, vi} from "vitest";

import {
    load_tex_renderer,
    render_inline_tex,
    render_tex_block,
    use_tex_renderer,
} from "../../src/markdown/tex_renderer.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

const render_to_string = vi.hoisted(() => vi.fn<(typeof katex)["renderToString"]>());

vi.mock("katex", async (import_original) => {
    const original = await import_original<typeof katex>();
    render_to_string.mockImplementation(original.renderToString);
    return {...original, renderToString: render_to_string};
});

it("loads KaTeX once the user writes a formula", async () => {
    const [content, set_content] = createSignal("$5, `$` and ```mathematica");
    render_with_app(() => {
        use_tex_renderer(content);
        return undefined;
    });
    flush();
    await new Promise((resolve) => {
        setTimeout(resolve, 50);
    });
    expect(render_inline_tex("x", "$$x$$")).toBeUndefined();
    expect(render_tex_block("x")).toBeUndefined();

    set_content("> ```math\n> x");
    flush();
    await vi.waitFor(() => {
        expect(render_inline_tex("x", "$$x$$")).toContain('class="katex"');
    });
    expect(render_tex_block("x")).toMatch(/^<p><span class="katex-display">/);
    expect(render_inline_tex(String.raw`\error{<}`, "$$<$$")).toBe(
        '<span class="tex-error">$$&lt;$$</span>',
    );
    expect(render_tex_block(String.raw`\error{<}`)).toBe(
        String.raw`<p><span class="tex-error">\error{&lt;}</span></p>`,
    );
});

// As Zulip's test of an unexpected exception of KaTeX.
it("does not hide errors that are not about the formula", async () => {
    await load_tex_renderer();
    render_to_string.mockImplementation(() => {
        throw new Error("unexpected");
    });
    expect(() => render_inline_tex("x", "$$x$$")).toThrow("unexpected");
    expect(() => render_tex_block("x")).toThrow("unexpected");
});
