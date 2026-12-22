// Tells when this client may have been cut off from the server for a
// while, following zulip/zulip's web/src/watchdog.ts (Apache-2.0):
// after the computer slept, or once the network is back. Requests
// that were pending then may never get an answer.

const CHECK_INTERVAL_MS = 5000;
// Browsers run the timers of a background tab once a minute, so a
// shorter gap does not mean that the computer slept.
const MIN_SLEEP_MS = 75_000;

// Calls on_wake until the signal aborts.
export function watch_for_wake(on_wake: () => void, signal: AbortSignal): void {
    let last_check = Date.now();
    function check(): void {
        const now = Date.now();
        const slept = now - last_check > MIN_SLEEP_MS;
        last_check = now;
        if (slept) {
            on_wake();
        }
    }
    const timer = setInterval(check, CHECK_INTERVAL_MS);
    signal.addEventListener("abort", () => {
        clearInterval(timer);
    });
    // Tells of the end of a sleep sooner than the timer.
    document.addEventListener("resume", check, {signal});
    document.addEventListener("visibilitychange", check, {signal});
    window.addEventListener("online", on_wake, {signal});
}
