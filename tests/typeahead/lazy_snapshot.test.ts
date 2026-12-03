import {createMemo, createRoot, createSignal, flush} from "solid-js";
import {describe, expect, it} from "vitest";

import {create_lazy_snapshot} from "../../src/typeahead/lazy_snapshot.ts";

describe("create_lazy_snapshot", () => {
    it("works the value out on the first get only", () => {
        let runs = 0;
        const snapshot = create_lazy_snapshot(() => {
            runs += 1;
            return runs;
        });
        expect(runs).toBe(0);
        expect(snapshot.get()).toBe(1);
        expect(snapshot.get()).toBe(1);
        expect(runs).toBe(1);
        snapshot.clear();
        expect(snapshot.get()).toBe(2);
    });

    it("does not make a reader track what the value reads", () => {
        const [source, set_source] = createSignal(1);
        const snapshot = create_lazy_snapshot(() => source() * 10);
        let reader_runs = 0;
        const {reader, dispose} = createRoot((dispose) => ({
            reader: createMemo(() => {
                reader_runs += 1;
                return snapshot.get();
            }),
            dispose,
        }));
        expect(reader()).toBe(10);
        set_source(2);
        flush();
        expect(reader()).toBe(10);
        expect(reader_runs).toBe(1);
        snapshot.clear();
        expect(snapshot.get()).toBe(20);
        dispose();
    });
});
