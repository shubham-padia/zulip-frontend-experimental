import {type Accessor, createMemo, createSignal, onSettled} from "solid-js";

import {is_same_day} from "./dates.ts";

// The time now, for texts such as "5 minutes ago" that follow the clock
// while a component is shown. `update` reads the clock right away, for
// data that is newer than the last tick.
export function create_clock(interval_ms: number): {now: Accessor<Date>; update: () => void} {
    const [now, set_now] = createSignal(new Date());
    const update = (): void => {
        set_now(new Date());
    };
    onSettled(() => {
        const timer = setInterval(update, interval_ms);
        return () => {
            clearInterval(timer);
        };
    });
    return {now, update};
}

const DAY_CHECK_INTERVAL_MS = 60_000;

// A time of the current day, which changes only when the local day
// does, for texts such as "Today" and "Yesterday". As the web app's
// update_timestamps, it checks every minute: a single timer until
// midnight is late by as long as the computer slept.
export function create_today(): Accessor<Date> {
    const {now} = create_clock(DAY_CHECK_INTERVAL_MS);
    return createMemo(now, {equals: is_same_day});
}
