// @vitest-environment jsdom

import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {upload_file} from "../../src/api/resumable_upload.ts";

const account = {csrf_token: "test-csrf-token"};
const file = new File(["hello"], "Zürich.txt", {type: "text/plain"});
const uploaded = {url: "/user_uploads/2/ab/Zurich.txt", filename: "Zürich.txt"};

type Reply = {
    status: number;
    headers?: Record<string, string>;
    body?: string;
    // Bytes to report as sent before the answer.
    sent?: number;
};
type Handler = (request: FakeXMLHttpRequest) => Reply | "network error" | "hang";

let requests: FakeXMLHttpRequest[] = [];
let handlers: Handler[] = [];

// A stand-in for XMLHttpRequest, answered by the next handler.
class FakeXMLHttpRequest extends EventTarget {
    readonly upload = new EventTarget();
    readonly headers: Record<string, string> = {};
    method = "";
    url = "";
    body: Blob | null = null;
    status = 0;
    statusText = "";
    responseText = "";
    aborted = false;
    private response_headers: Record<string, string> = {};

    open(method: string, url: string): void {
        this.method = method;
        this.url = url;
    }

    setRequestHeader(name: string, value: string): void {
        this.headers[name] = value;
    }

    getResponseHeader(name: string): string | null {
        return this.response_headers[name] ?? null;
    }

    send(body: Blob | null): void {
        this.body = body;
        requests.push(this);
        const reply = handlers.shift()!(this);
        if (reply === "hang") {
            return;
        }
        queueMicrotask(() => {
            if (reply === "network error") {
                this.dispatchEvent(new Event("error"));
                return;
            }
            if (reply.sent !== undefined) {
                this.upload.dispatchEvent(
                    Object.assign(new Event("progress"), {loaded: reply.sent}),
                );
            }
            this.status = reply.status;
            this.statusText = "Status text";
            this.responseText = reply.body ?? "";
            this.response_headers = reply.headers ?? {};
            this.dispatchEvent(new Event("load"));
        });
    }

    abort(): void {
        this.aborted = true;
        this.dispatchEvent(new Event("abort"));
    }
}

const created: Handler = () => ({
    status: 201,
    headers: {Location: "http://internal.example/api/v1/tus/2/ab/Zurich.txt"},
});
const done: Handler = () => ({status: 200, body: JSON.stringify(uploaded), sent: 5});
const has_bytes =
    (count: number): Handler =>
    () => ({status: 200, headers: {"Upload-Offset": String(count)}});

function summary(): string[] {
    return requests.map(({method, url, headers}) =>
        [method, url, headers["Upload-Offset"]].filter((part) => part !== undefined).join(" "),
    );
}

beforeEach(() => {
    vi.useFakeTimers();
    requests = [];
    handlers = [];
    vi.stubGlobal("XMLHttpRequest", FakeXMLHttpRequest);
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

it("creates the upload, and sends the file with its progress", async () => {
    handlers = [created, done];
    const progress: number[] = [];
    const result = await upload_file({
        account,
        file,
        on_progress(fraction) {
            progress.push(fraction);
        },
    });
    expect(result).toEqual(uploaded);
    expect(summary()).toEqual([
        "POST /api/v1/tus/",
        // On this server, whatever name it has behind a proxy.
        "PATCH /api/v1/tus/2/ab/Zurich.txt 0",
    ]);
    expect(requests[0]!.headers).toEqual({
        "Tus-Resumable": "1.0.0",
        "Upload-Length": "5",
        "Upload-Metadata": "filename WsO8cmljaC50eHQ=,filetype dGV4dC9wbGFpbg==",
    });
    expect(requests[1]!.headers["Content-Type"]).toBe("application/offset+octet-stream");
    expect(progress).toEqual([1]);
});

it("needs no second request for an empty file", async () => {
    handlers = [
        () => ({
            status: 201,
            headers: {Location: "/api/v1/tus/2/ab/empty"},
            body: JSON.stringify(uploaded),
        }),
    ];
    expect(await upload_file({account, file: new File([], "empty")})).toEqual(uploaded);
    expect(requests).toHaveLength(1);
});

it("goes on where it stopped after the connection was lost", async () => {
    handlers = [created, () => "network error", () => "network error", has_bytes(2), done];
    const progress: number[] = [];
    const result = upload_file({
        account,
        file,
        on_progress(fraction) {
            progress.push(fraction);
        },
    });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await result).toEqual(uploaded);
    expect(summary().slice(2)).toEqual([
        "HEAD /api/v1/tus/2/ab/Zurich.txt",
        "HEAD /api/v1/tus/2/ab/Zurich.txt",
        "PATCH /api/v1/tus/2/ab/Zurich.txt 2",
    ]);
    expect(requests.at(-1)!.body!.size).toBe(3);
    expect(progress).toEqual([1]);
});

it("starts again when the server has lost the upload, or its answer was lost", async () => {
    handlers = [
        created,
        () => "network error",
        () => ({status: 404}),
        created,
        () => "network error",
        has_bytes(5),
        () => ({status: 204}),
        created,
        done,
    ];
    const result = upload_file({account, file});
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await result).toEqual(uploaded);
    expect(handlers).toEqual([]);
});

it("gives up after a few failures, but not while offline", async () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    handlers = Array.from({length: 40}, () => () => "network error");
    const result = upload_file({account, file});
    const rejection = expect(result).rejects.toBeInstanceOf(TypeError);
    await vi.advanceTimersByTimeAsync(200_000);
    expect(requests.length).toBeGreaterThan(1);
    online.mockReturnValue(true);
    const before = requests.length;
    await vi.advanceTimersByTimeAsync(400_000);
    await rejection;
    expect(requests.length - before).toBeLessThanOrEqual(5);
});

it("reports why the server refuses a file", async () => {
    handlers = [
        () => ({status: 413, body: JSON.stringify({message: "Upload would exceed your quota."})}),
    ];
    await expect(upload_file({account, file})).rejects.toMatchObject({
        message: "Upload would exceed your quota.",
        code: "BAD_REQUEST",
        http_status: 413,
    });
    handlers = [() => ({status: 403, body: "<html>"})];
    await expect(upload_file({account, file})).rejects.toMatchObject({code: "BAD_RESPONSE"});
    handlers = [() => ({status: 201})];
    await expect(upload_file({account, file})).rejects.toMatchObject({code: "BAD_RESPONSE"});
});

it("stops when canceled, and lets the server delete what it has", async () => {
    const fetch_mock = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetch_mock);
    handlers = [created, () => "hang"];
    const controller = new AbortController();
    const result = upload_file({account, file, signal: controller.signal});
    const rejection = expect(result).rejects.toMatchObject({name: "AbortError"});
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    await rejection;
    expect(requests[1]!.aborted).toBe(true);
    expect(fetch_mock.mock.calls).toEqual([
        ["/api/v1/tus/2/ab/Zurich.txt", {method: "DELETE", headers: {"Tus-Resumable": "1.0.0"}}],
    ]);
    // Nothing starts with a signal that has aborted.
    await expect(upload_file({account, file, signal: AbortSignal.abort()})).rejects.toMatchObject({
        name: "AbortError",
    });
    expect(requests).toHaveLength(2);
});
