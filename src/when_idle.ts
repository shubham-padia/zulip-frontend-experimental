// Work that can wait until the browser has nothing else to do.

const FALLBACK_DELAY_MS = 1000;

// Returns a function that cancels it.
export function when_idle(work: () => void): () => void {
    // Safari does not have it.
    if (!("requestIdleCallback" in window)) {
        const timer = setTimeout(work, FALLBACK_DELAY_MS);
        return () => {
            clearTimeout(timer);
        };
    }
    const handle = window.requestIdleCallback(work);
    return () => {
        window.cancelIdleCallback(handle);
    };
}
