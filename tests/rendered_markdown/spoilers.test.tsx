import {afterEach, expect, it, vi} from "vitest";

import {render_content} from "../fixtures/render_content.tsx";

afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, "animate");
    Reflect.deleteProperty(HTMLElement.prototype, "getAnimations");
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});

const SPOILER =
    '<div class="spoiler-block"><div class="spoiler-header"><p>header</p></div><div class="spoiler-content" aria-hidden="true"><p>secret</p></div></div>';

type FakeAnimation = EventTarget & {keyframes: Keyframe[]; is_over: boolean; cancel: () => void};

// Records the animations that elements start, which jsdom lacks.
function stub_animations(reduced_motion: boolean): FakeAnimation[] {
    const animations: FakeAnimation[] = [];
    vi.stubGlobal(
        "matchMedia",
        vi.fn((query: string) => ({matches: reduced_motion && query.includes("reduce")})),
    );
    // jsdom has no Animation to return, so the fake is set as a
    // plain property value.
    Object.defineProperties(HTMLElement.prototype, {
        animate: {
            configurable: true,
            value(keyframes: Keyframe[]): FakeAnimation {
                const animation = Object.assign(new EventTarget(), {
                    keyframes,
                    is_over: false,
                    cancel() {
                        animation.is_over = true;
                    },
                });
                animations.push(animation);
                return animation;
            },
        },
        getAnimations: {
            configurable: true,
            // As a browser, only those still running.
            value: () => animations.filter((animation) => !animation.is_over),
        },
    });
    return animations;
}

it("slides spoilers open and closed", () => {
    const animations = stub_animations(false);
    const app = render_content(SPOILER);
    const header = app.container.querySelector<HTMLElement>(".spoiler-header")!;
    const content = app.container.querySelector(".spoiler-content")!;

    header.click();
    expect(content.classList.contains("spoiler-content-open")).toBe(true);
    expect(animations.map((animation) => animation.keyframes[0]!["opacity"])).toEqual([0]);

    header.click();
    expect(content.classList.contains("spoiler-content-open")).toBe(false);
    // The closing spoiler stays shown until its animation ends.
    expect(content.classList.contains("spoiler-content-closing")).toBe(true);
    expect(animations[1]!.keyframes[0]!["opacity"]).toBe(1);
    animations[1]!.dispatchEvent(new Event("finish"));
    expect(content.classList.contains("spoiler-content-closing")).toBe(false);
    app.dispose();
});

it("stops a spoiler's animation when it is clicked again", () => {
    const animations = stub_animations(false);
    const app = render_content(SPOILER);
    const header = app.container.querySelector<HTMLElement>(".spoiler-header")!;
    header.click();
    header.click();
    expect(animations.map((animation) => animation.is_over)).toEqual([true, false]);
    app.dispose();
});

it("does not animate spoilers for users who prefer reduced motion", () => {
    const animations = stub_animations(true);
    const app = render_content(SPOILER);
    app.container.querySelector<HTMLElement>(".spoiler-header")!.click();
    expect(
        app.container.querySelector(".spoiler-content")!.classList.contains("spoiler-content-open"),
    ).toBe(true);
    expect(animations).toEqual([]);
    app.dispose();
});
