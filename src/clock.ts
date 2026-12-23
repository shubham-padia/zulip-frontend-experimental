import {type Accessor, createSignal, onSettled} from "solid-js";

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
