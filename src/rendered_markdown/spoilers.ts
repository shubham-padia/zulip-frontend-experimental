// Spoilers slide open and closed, as in zulip/zulip's
// web/src/spoilers.ts (Apache-2.0), unless the user prefers reduced
// motion.

const SPOILER_ANIMATION_MS = 250;

function prefers_reduced_motion(): boolean {
    return (
        typeof window.matchMedia !== "function" ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
}

// Animates a spoiler's content to its new state, which its
// spoiler-content-open class already shows.
export function animate_spoiler(spoiler_content: HTMLElement, open: boolean): void {
    if (typeof spoiler_content.animate !== "function" || prefers_reduced_motion()) {
        return;
    }
    for (const animation of spoiler_content.getAnimations()) {
        animation.cancel();
    }
    // A closing spoiler stays shown until it has slid shut.
    spoiler_content.classList.toggle("spoiler-content-closing", !open);
    const height = `${spoiler_content.scrollHeight}px`;
    const frames = [
        {height: "0px", opacity: 0},
        {height, opacity: 1},
    ];
    const animation = spoiler_content.animate(open ? frames : frames.toReversed(), {
        duration: SPOILER_ANIMATION_MS,
        easing: "ease-in-out",
    });
    animation.addEventListener("finish", () => {
        spoiler_content.classList.remove("spoiler-content-closing");
    });
}
