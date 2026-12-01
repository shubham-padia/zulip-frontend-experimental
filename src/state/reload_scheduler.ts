// When to reload the state after the server was upgraded, following
// zulip/zulip's web/src/reload.ts (Apache-2.0). Every client learns
// of the upgrade at about the same time, so each waits a random
// extra delay of up to 5 minutes, to spread the load on the server.
// A client reloads once the user is idle, for longer while they
// compose a message, and after 30 minutes in any case.

const MINUTE_MS = 60 * 1000;
const MAX_RANDOM_VARIANCE_MS = 5 * MINUTE_MS;
const UNCONDITIONAL_TIMEOUT_MS = 30 * MINUTE_MS;
const COMPOSING_IDLE_TIMEOUT_MS = 7 * MINUTE_MS;
const BASIC_IDLE_TIMEOUT_MS = MINUTE_MS;

export type ReloadScheduler = {
    // The user did something, so the idle timer starts again.
    note_activity: () => void;
    // The user opened or closed the compose box.
    note_composing: (composing: boolean) => void;
    stop: () => void;
};

export function schedule_reload(options: {
    composing: boolean;
    reload: () => void;
    random: () => number;
}): ReloadScheduler {
    const random_variance_ms = Math.floor(options.random() * MAX_RANDOM_VARIANCE_MS);
    let composing = options.composing;
    let idle_timer: ReturnType<typeof setTimeout> | undefined;

    function stop(): void {
        clearTimeout(unconditional_timer);
        clearTimeout(idle_timer);
    }
    function reload(): void {
        stop();
        options.reload();
    }
    function restart_idle_timer(): void {
        clearTimeout(idle_timer);
        const idle_timeout_ms = composing ? COMPOSING_IDLE_TIMEOUT_MS : BASIC_IDLE_TIMEOUT_MS;
        idle_timer = setTimeout(reload, idle_timeout_ms + random_variance_ms);
    }

    const unconditional_timer = setTimeout(reload, UNCONDITIONAL_TIMEOUT_MS + random_variance_ms);
    restart_idle_timer();

    return {
        note_activity: restart_idle_timer,
        note_composing(now_composing) {
            composing = now_composing;
            restart_idle_timer();
        },
        stop,
    };
}
