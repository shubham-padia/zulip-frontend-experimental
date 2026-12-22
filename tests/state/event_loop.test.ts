import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import type {ServerEvent} from "../../src/api/server_events.ts";
import type {EventLoopOptions, EventQueue} from "../../src/state/event_loop.ts";
import {retry_delay_seconds, start_event_loop} from "../../src/state/event_loop.ts";

const account = {csrf_token: "test-csrf-token"};

type Reply = [number, unknown] | Error | "hang";

// A fetch stub that answers polls in order. "hang" waits until the
// request is aborted, like a long poll with no events.
function stub_polls(replies: Reply[]): {
    fetch_mock: ReturnType<typeof vi.fn<typeof fetch>>;
    params: () => Record<string, string>[];
} {
    const queue = [...replies];
    const fetch_mock = vi.fn<typeof fetch>(async (_input, init) => {
        const reply = queue.shift() ?? "hang";
        if (reply === "hang") {
            return new Promise<Response>((_resolve, reject) => {
                init?.signal?.addEventListener("abort", () => {
                    reject(new DOMException("Aborted", "AbortError"));
                });
            });
        }
        await Promise.resolve();
        if (reply instanceof Error) {
            throw reply;
        }
        return Response.json(reply[1], {status: reply[0]});
    });
    vi.stubGlobal("fetch", fetch_mock);
    return {
        fetch_mock,
        params: () =>
            fetch_mock.mock.calls.map(([input]) => {
                if (typeof input !== "string") {
                    throw new TypeError("Expected a URL string");
                }
                return Object.fromEntries(new URL(input, "http://zulip.test").searchParams);
            }),
    };
}

function events_reply(events: Record<string, unknown>[]): Reply {
    return [200, {result: "success", msg: "", events, queue_id: "q1"}];
}

const heartbeat = {type: "heartbeat", id: 5};
const reaction = {
    type: "reaction",
    op: "add",
    message_id: 1,
    user_id: 8,
    emoji_name: "tada",
    emoji_code: "1f389",
    reaction_type: "unicode_emoji",
    id: 6,
};

function start(overrides: Partial<EventLoopOptions> = {}): {
    applied: ServerEvent[][];
    options: EventLoopOptions;
    loop: ReturnType<typeof start_event_loop>;
} {
    const applied: ServerEvent[][] = [];
    const options: EventLoopOptions = {
        account,
        queue: {queue_id: "q1", last_event_id: 4, longpoll_timeout_seconds: 90},
        on_events(events) {
            applied.push(events);
        },
        on_queue_lost: vi.fn(async () => {
            await Promise.resolve();
            return {queue_id: "q2", last_event_id: -1, longpoll_timeout_seconds: 90};
        }),
        random: () => 0,
        ...overrides,
    };
    return {applied, options, loop: start_event_loop(options)};
}

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe("start_event_loop", () => {
    it("applies each poll's events together and advances last_event_id", async () => {
        const {params} = stub_polls([
            events_reply([heartbeat]),
            events_reply([reaction, {type: "unknown", id: 7}]),
        ]);
        const {applied, loop} = start();
        await vi.advanceTimersByTimeAsync(0);
        expect(applied.map((events) => events.map((event) => event.id))).toEqual([[5], [6]]);
        expect(params()).toEqual([
            {queue_id: "q1", last_event_id: "4", dont_block: "false"},
            {queue_id: "q1", last_event_id: "5", dont_block: "false"},
            {queue_id: "q1", last_event_id: "7", dont_block: "false"},
        ]);
        loop.stop();
        await loop.done;
    });

    it("does not apply an empty poll", async () => {
        stub_polls([events_reply([])]);
        const {applied, loop} = start();
        await vi.advanceTimersByTimeAsync(0);
        expect(applied).toEqual([]);
        loop.stop();
        await loop.done;
    });

    it("polls again when a poll times out", async () => {
        const {fetch_mock, params} = stub_polls(["hang", events_reply([heartbeat])]);
        const {applied, loop} = start();
        await vi.advanceTimersByTimeAsync(89_000);
        expect(fetch_mock).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(1000);
        expect(applied).toHaveLength(1);
        expect(params()[1]).toEqual({queue_id: "q1", last_event_id: "4", dont_block: "false"});
        loop.stop();
        await loop.done;
    });

    it("backs off exponentially on network and server errors", async () => {
        const {fetch_mock, params} = stub_polls([
            new TypeError("Failed to fetch"),
            [502, "Bad gateway"],
            [500, {}],
            events_reply([heartbeat]),
        ]);
        const {applied, loop} = start();
        await vi.advanceTimersByTimeAsync(0);
        expect(fetch_mock).toHaveBeenCalledTimes(1);
        // With no jitter: 2 ** 0.5 / 2, then 2 ** 1 / 2, then 2 ** 1.5 / 2.
        await vi.advanceTimersByTimeAsync(708);
        expect(fetch_mock).toHaveBeenCalledTimes(2);
        await vi.advanceTimersByTimeAsync(1000);
        expect(fetch_mock).toHaveBeenCalledTimes(3);
        await vi.advanceTimersByTimeAsync(1414);
        // The fourth poll succeeds, and the fifth waits for events.
        expect(fetch_mock).toHaveBeenCalledTimes(5);
        expect(applied).toHaveLength(1);
        expect(params().map((request) => request["dont_block"])).toEqual([
            "false",
            "true",
            "true",
            "true",
            "false",
        ]);
        loop.stop();
        await loop.done;
    });

    it("removes its abort listeners after each retry", async () => {
        const add_spy = vi.spyOn(AbortSignal.prototype, "addEventListener");
        const remove_spy = vi.spyOn(AbortSignal.prototype, "removeEventListener");
        stub_polls([new TypeError("Failed to fetch"), new TypeError("Failed to fetch")]);
        const {loop} = start();
        await vi.advanceTimersByTimeAsync(5000);
        const removed = new Set(remove_spy.mock.calls.map(([, listener]) => listener));
        const live = add_spy.mock.calls.filter(([, listener]) => !removed.has(listener));
        // Only the pending poll and the fetch stub listen now.
        expect(live).toHaveLength(2);
        loop.stop();
        await loop.done;
        vi.restoreAllMocks();
    });

    it("waits for a rate limit's retry-after", async () => {
        const {fetch_mock} = stub_polls([
            [429, {result: "error", msg: "", code: "RATE_LIMIT_HIT", "retry-after": 10}],
            events_reply([heartbeat]),
        ]);
        const {loop} = start();
        await vi.advanceTimersByTimeAsync(9999);
        expect(fetch_mock).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(1);
        expect(fetch_mock).toHaveBeenCalledTimes(3);
        loop.stop();
        await loop.done;
    });

    it("registers a new queue when the server dropped ours", async () => {
        const {params} = stub_polls([
            [
                400,
                {
                    result: "error",
                    msg: "Bad event queue ID: q1",
                    code: "BAD_EVENT_QUEUE_ID",
                    queue_id: "q1",
                },
            ],
            events_reply([heartbeat]),
        ]);
        const {options, loop} = start();
        await vi.advanceTimersByTimeAsync(0);
        expect(options.on_queue_lost).toHaveBeenCalledTimes(1);
        expect(params().slice(1)).toEqual([
            {queue_id: "q2", last_event_id: "-1", dont_block: "false"},
            {queue_id: "q2", last_event_id: "5", dont_block: "false"},
        ]);
        expect(loop.queue_id()).toBe("q2");
        loop.stop();
        await loop.done;
    });

    it("retries registering a new queue with backoff", async () => {
        stub_polls([
            [400, {result: "error", msg: "", code: "BAD_EVENT_QUEUE_ID"}],
            events_reply([heartbeat]),
        ]);
        let attempts = 0;
        const {loop} = start({
            async on_queue_lost() {
                await Promise.resolve();
                attempts += 1;
                if (attempts === 1) {
                    throw new TypeError("Failed to fetch");
                }
                const queue: EventQueue = {
                    queue_id: "q2",
                    last_event_id: -1,
                    longpoll_timeout_seconds: 90,
                };
                return queue;
            },
        });
        await vi.advanceTimersByTimeAsync(0);
        expect(attempts).toBe(1);
        await vi.advanceTimersByTimeAsync(708);
        expect(attempts).toBe(2);
        expect(loop.queue_id()).toBe("q2");
        loop.stop();
        await loop.done;
    });

    it("stops a pending poll", async () => {
        const {fetch_mock} = stub_polls(["hang"]);
        const {applied, loop} = start();
        await vi.advanceTimersByTimeAsync(0);
        loop.stop();
        await loop.done;
        expect(fetch_mock.mock.calls[0]![1]!.signal!.aborted).toBe(true);
        await vi.advanceTimersByTimeAsync(100_000);
        expect(fetch_mock).toHaveBeenCalledTimes(1);
        expect(applied).toEqual([]);
    });

    it("stops while waiting to retry", async () => {
        const {fetch_mock} = stub_polls([new TypeError("Failed to fetch")]);
        const {loop} = start();
        await vi.advanceTimersByTimeAsync(0);
        loop.stop();
        await loop.done;
        expect(fetch_mock).toHaveBeenCalledTimes(1);
    });

    it("reports failures from the eighth in a row, until a poll succeeds", async () => {
        const failure = new TypeError("Failed to fetch");
        stub_polls([...Array.from({length: 9}, () => failure), events_reply([heartbeat])]);
        const on_status = vi.fn();
        const {loop} = start({on_status});
        // With no jitter, the first seven delays add up to 17.6 s.
        await vi.advanceTimersByTimeAsync(17_000);
        expect(on_status).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(700);
        expect(on_status.mock.calls).toEqual([[{kind: "failing", retry_delay_seconds: 8}]]);
        await vi.advanceTimersByTimeAsync(8000);
        expect(on_status.mock.calls.slice(1)).toEqual([
            [{kind: "failing", retry_delay_seconds: 11}],
        ]);
        await vi.advanceTimersByTimeAsync(11_300);
        expect(on_status.mock.calls.slice(2)).toEqual([[{kind: "connected"}]]);
        loop.stop();
        await loop.done;
    });

    it("polls at once when asked to retry during the delay", async () => {
        const {fetch_mock, params} = stub_polls([
            new TypeError("Failed to fetch"),
            events_reply([heartbeat]),
        ]);
        const {applied, loop} = start();
        await vi.advanceTimersByTimeAsync(0);
        expect(fetch_mock).toHaveBeenCalledTimes(1);
        loop.retry_now();
        await vi.advanceTimersByTimeAsync(0);
        expect(applied).toHaveLength(1);
        expect(params()[1]).toEqual({queue_id: "q1", last_event_id: "4", dont_block: "true"});
        loop.stop();
        await loop.done;
    });

    it("restarts a pending poll when asked to retry", async () => {
        const {fetch_mock} = stub_polls(["hang", events_reply([heartbeat])]);
        const {applied, loop} = start();
        await vi.advanceTimersByTimeAsync(0);
        loop.retry_now();
        await vi.advanceTimersByTimeAsync(0);
        expect(fetch_mock.mock.calls[0]![1]!.signal!.aborted).toBe(true);
        expect(applied).toHaveLength(1);
        loop.stop();
        await loop.done;
    });

    it("asks for an immediate answer after a wake, and forgets earlier failures", async () => {
        const failure = new TypeError("Failed to fetch");
        const {fetch_mock, params} = stub_polls([
            ...Array.from({length: 10}, () => failure),
            events_reply([heartbeat]),
            "hang",
            failure,
        ]);
        const {applied, loop} = start({random: () => 1});
        await vi.advanceTimersByTimeAsync(100_000);
        expect(fetch_mock).toHaveBeenCalledTimes(10);
        loop.wake();
        await vi.advanceTimersByTimeAsync(0);
        expect(applied).toHaveLength(1);
        expect(params().at(-1)!["dont_block"]).toBe("false");

        // A pending poll may never get an answer.
        loop.wake();
        await vi.advanceTimersByTimeAsync(0);
        expect(fetch_mock.mock.calls[11]![1]!.signal!.aborted).toBe(true);
        expect(params()[12]!["dont_block"]).toBe("true");
        // The network may come back a little later.
        await vi.advanceTimersByTimeAsync(1500);
        expect(fetch_mock).toHaveBeenCalledTimes(14);
        loop.stop();
        await loop.done;
    });

    it("registers again on a new connection after a wake", async () => {
        stub_polls([[400, {result: "error", msg: "", code: "BAD_EVENT_QUEUE_ID"}]]);
        const signals: AbortSignal[] = [];
        const {loop} = start({
            async on_queue_lost(signal) {
                signals.push(signal);
                if (signals.length === 1) {
                    await new Promise((_resolve, reject) => {
                        signal.addEventListener("abort", () => {
                            reject(new DOMException("Aborted", "AbortError"));
                        });
                    });
                }
                return {queue_id: "q2", last_event_id: -1, longpoll_timeout_seconds: 90};
            },
        });
        await vi.advanceTimersByTimeAsync(0);
        loop.retry_now();
        await vi.advanceTimersByTimeAsync(0);
        expect(signals).toHaveLength(1);
        loop.wake();
        await vi.advanceTimersByTimeAsync(0);
        expect(signals).toHaveLength(2);
        expect(signals[0]!.aborted).toBe(true);
        loop.stop();
        await loop.done;
    });

    it("ignores a retry between polls", async () => {
        const {fetch_mock} = stub_polls([events_reply([heartbeat])]);
        const {loop} = start({
            on_events() {
                loop.retry_now();
            },
        });
        await vi.advanceTimersByTimeAsync(0);
        expect(fetch_mock).toHaveBeenCalledTimes(2);
        loop.stop();
        await loop.done;
    });

    it("registers a new queue when asked to reload", async () => {
        const {params} = stub_polls(["hang"]);
        const on_status = vi.fn();
        const {options, loop} = start({on_status});
        await vi.advanceTimersByTimeAsync(0);
        loop.reload();
        // A retry asked for with the reload changes nothing.
        loop.retry_now();
        await vi.advanceTimersByTimeAsync(0);
        expect(options.on_queue_lost).toHaveBeenCalledTimes(1);
        expect(params()[1]).toEqual({queue_id: "q2", last_event_id: "-1", dont_block: "false"});
        // Registering shows the server is reachable, before any poll
        // returns.
        expect(on_status.mock.calls).toEqual([[{kind: "reloading"}], [{kind: "connected"}]]);
        loop.stop();
        await loop.done;
    });

    it("reloads once for a reload asked for while reloading", async () => {
        stub_polls([
            [400, {result: "error", msg: "", code: "BAD_EVENT_QUEUE_ID"}],
            events_reply([heartbeat]),
        ]);
        let lost = 0;
        const {loop} = start({
            async on_queue_lost() {
                lost += 1;
                loop.reload();
                await Promise.resolve();
                return {queue_id: "q2", last_event_id: -1, longpoll_timeout_seconds: 90};
            },
        });
        await vi.advanceTimersByTimeAsync(0);
        expect(lost).toBe(1);
        loop.stop();
        await loop.done;
    });

    it("uses Math.random for jitter by default", async () => {
        const {fetch_mock} = stub_polls([new TypeError("Failed to fetch")]);
        vi.spyOn(Math, "random").mockReturnValue(1);
        const loop = start_event_loop({
            account,
            queue: {queue_id: "q1", last_event_id: 4, longpoll_timeout_seconds: 90},
            on_events: vi.fn(),
            on_queue_lost: vi.fn(),
        });
        await vi.advanceTimersByTimeAsync(1413);
        expect(fetch_mock).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(2);
        expect(fetch_mock).toHaveBeenCalledTimes(2);
        loop.stop();
        await loop.done;
        vi.restoreAllMocks();
    });
});

describe("retry_delay_seconds", () => {
    it("caps the backoff at 45 to 90 seconds", () => {
        expect(retry_delay_seconds(new TypeError("x"), 20, () => 0)).toBe(45);
        expect(retry_delay_seconds(new TypeError("x"), 20, () => 1)).toBe(90);
    });

    it("keeps the backoff when it is longer than retry-after", () => {
        const error = new ApiError({
            msg: "",
            code: "RATE_LIMIT_HIT",
            http_status: 429,
            retry_after: 1,
        });
        expect(retry_delay_seconds(error, 20, () => 0)).toBe(45);
    });

    it("ignores retry-after outside a 429 response", () => {
        const error = new ApiError({
            msg: "",
            code: "BAD_REQUEST",
            http_status: 400,
            retry_after: 100,
        });
        expect(retry_delay_seconds(error, 0, () => 0)).toBeCloseTo(0.707);
    });
});
