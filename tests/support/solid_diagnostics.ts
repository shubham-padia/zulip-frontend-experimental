// Makes a unit test fail when Solid reports a mistake, such as a value
// read where it can never update. Solid only logs a warning, which is
// easy to miss.

import {afterEach} from "vitest";

// Reports that are not mistakes by themselves.
const ALLOWED_CODES = new Set([
    // The buddy list reads every user, on purpose.
    "HUGE_FAN_IN",
    // Solid counts the option of a select that the browser unselects
    // as an edit that was lost.
    "UNCOMMITTED_INPUT_OVERWRITTEN",
]);

const reports: string[] = [];
const original_warn = console.warn;
console.warn = (...args: unknown[]): void => {
    const [message] = args;
    const code = typeof message === "string" ? /^\[([A-Z_]+)\]/.exec(message)?.[1] : undefined;
    if (code !== undefined && !ALLOWED_CODES.has(code)) {
        // The stack says which component read the value.
        reports.push(new Error(String(message)).stack ?? String(message));
        return;
    }
    original_warn(...args);
};

afterEach(() => {
    const [first] = reports;
    reports.length = 0;
    if (first !== undefined) {
        throw new Error(`Solid reported a mistake: ${first}`);
    }
});
