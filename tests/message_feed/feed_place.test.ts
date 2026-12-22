import {expect, it} from "vitest";

import {change_layout_around_feed, register_feed_place} from "../../src/message_feed/feed_place.ts";

it("puts each feed's place back after the change", () => {
    const steps: string[] = [];
    const unregister = register_feed_place(() => {
        steps.push("hold");
        return () => {
            steps.push("restore");
        };
    });
    // A feed that rests at its bottom has no place to keep.
    const unregister_resting = register_feed_place(() => undefined);
    const change = (): void => {
        steps.push("change");
    };
    change_layout_around_feed(change);
    expect(steps).toEqual(["hold", "change", "restore"]);

    unregister();
    unregister_resting();
    change_layout_around_feed(change);
    expect(steps).toEqual(["hold", "change", "restore", "change"]);
});
