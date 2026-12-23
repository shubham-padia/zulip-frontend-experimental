// @vitest-environment jsdom

import {createRoot, createStore, flush} from "solid-js";
import {describe, expect, it} from "vitest";

import {favicon_svg, format_favicon_count, use_unread_favicon} from "../../src/layout/favicon.ts";
import type {AppState} from "../../src/state/types.ts";
import {add_unread, remove_unread} from "../../src/state/unread.ts";
import {make_app_state} from "../fixtures/app_state.ts";

function favicon_hrefs(): string[] {
    return [...document.head.querySelectorAll<HTMLLinkElement>("link[rel=icon]")].map(
        (link) => link.href,
    );
}

describe("format_favicon_count", () => {
    it("abbreviates as the web app does", () => {
        expect(format_favicon_count(0)).toBe("");
        expect(format_favicon_count(7)).toBe("7");
        expect(format_favicon_count(999)).toBe("999");
        expect(format_favicon_count(1000)).toBe("1K");
        expect(format_favicon_count(25_400)).toBe("25K");
        expect(format_favicon_count(3_000_000)).toBe("3M");
        expect(format_favicon_count(10 ** 15)).toBe("∞");
    });
});

describe("favicon_svg", () => {
    it("draws the logo alone without unread messages", () => {
        const svg = favicon_svg(0, false);
        expect(svg).toContain("<path");
        expect(svg).not.toContain("<text");
        expect(svg).not.toContain("<circle");
    });

    it("draws the count, narrower when long, and a dot for direct messages", () => {
        expect(favicon_svg(5, false)).toContain('font-size="11">5</text>');
        expect(favicon_svg(999, true)).toContain(
            'textLength="14" lengthAdjust="spacingAndGlyphs">999</text>',
        );
        expect(favicon_svg(150, true)).toContain("<circle");
    });
});

describe("use_unread_favicon", () => {
    it("follows the unread counts and goes away when disposed", () => {
        const [state, set_state] = createStore<AppState>(make_app_state());
        const dispose = createRoot((dispose_root) => {
            use_unread_favicon(state);
            return dispose_root;
        });
        flush();
        expect(favicon_hrefs()).toEqual([
            `data:image/svg+xml,${encodeURIComponent(favicon_svg(0, false))}`,
        ]);
        set_state((draft) => {
            add_unread(draft, 41, {conversation: "8"});
            add_unread(draft, 42, {stream_id: 9, topic: "lunch"});
        });
        flush();
        expect(favicon_hrefs()).toEqual([
            `data:image/svg+xml,${encodeURIComponent(favicon_svg(2, true))}`,
        ]);
        set_state((draft) => {
            remove_unread(draft, 41);
        });
        flush();
        expect(favicon_hrefs()).toEqual([
            `data:image/svg+xml,${encodeURIComponent(favicon_svg(1, false))}`,
        ]);
        dispose();
        expect(favicon_hrefs()).toEqual([]);
    });
});
