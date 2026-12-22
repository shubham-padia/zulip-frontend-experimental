// Small choices kept in the browser's localStorage as JSON. Storage
// can be blocked by the browser's privacy settings; the choices then
// last until a reload.

import type * as z from "zod/mini";

import {parse_json} from "../util.ts";

// The saved value, or undefined if there is none, it is not valid,
// or storage is blocked.
export function load_saved<T>(key: string, schema: z.ZodMiniType<T>): T | undefined {
    let text: string | null;
    try {
        text = localStorage.getItem(key);
    } catch {
        return undefined;
    }
    if (text === null) {
        return undefined;
    }
    const result = schema.safeParse(parse_json(text));
    return result.success ? result.data : undefined;
}

export function save(key: string, value: unknown): void {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // See above.
    }
}
