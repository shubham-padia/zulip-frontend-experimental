// Locks that the tabs of this browser share, by name. A tab that closes
// or reloads lets go of its locks.

// The browser has them only on secure pages. Elsewhere, only the tasks of
// this tab wait for each other.
const last_tasks = new Map<string, Promise<unknown>>();

async function run_after(previous: Promise<unknown>, task: () => Promise<void>): Promise<void> {
    try {
        await previous;
    } catch {
        // Its own caller handles it.
    }
    await task();
}

// Runs the task while no other task with the lock runs, in the order
// they were asked for.
export async function with_lock(lock_name: string, task: () => Promise<void>): Promise<void> {
    if (typeof navigator !== "undefined" && "locks" in navigator) {
        await navigator.locks.request(lock_name, task);
        return;
    }
    const previous = last_tasks.get(lock_name);
    const running = previous === undefined ? task() : run_after(previous, task);
    last_tasks.set(lock_name, running);
    try {
        await running;
    } finally {
        if (last_tasks.get(lock_name) === running) {
            last_tasks.delete(lock_name);
        }
    }
}
