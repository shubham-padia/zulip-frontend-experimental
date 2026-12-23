// The ids of a list's rows that a request is under way for, such as the
// removal of a member.

import {createSignal} from "solid-js";

export function create_pending_ids(): {
    is_pending: (id: number) => boolean;
    // Runs the request, with the row marked until it ends.
    run: (id: number, request: () => Promise<void>) => Promise<void>;
} {
    const [ids, set_ids] = createSignal<ReadonlySet<number>>(new Set());
    return {
        is_pending: (id) => ids().has(id),
        async run(id, request) {
            set_ids((current) => new Set([...current, id]));
            try {
                await request();
            } finally {
                set_ids((current) => new Set([...current].filter((other) => other !== id)));
            }
        },
    };
}
