import {afterEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {get_thumbnail_status, get_upload, upload_file} from "../../src/api/uploads.ts";
import {requests_of, stub_fetch_sequence, success} from "../fixtures/server_payloads.ts";

const account = {csrf_token: "test-csrf-token"};

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("get_upload", () => {
    it("fetches a file", async () => {
        const fetch_mock = stub_fetch_sequence([[200, "file contents"]]);
        const controller = new AbortController();
        const blob = await get_upload(
            account,
            "/user_uploads/thumbnail/2/4e/m2A3MSq/photo.png/840x560.webp",
            controller.signal,
        );
        expect(await blob.text()).toBe('"file contents"');
        const [input, init] = fetch_mock.mock.calls[0]!;
        expect(input).toBe("/user_uploads/thumbnail/2/4e/m2A3MSq/photo.png/840x560.webp");
        expect(init?.signal).toBe(controller.signal);
    });

    it("rejects with an ApiError when the server refuses", async () => {
        stub_fetch_sequence([[404, {result: "error", msg: "", code: "BAD_REQUEST"}]]);
        const rejection = expect(get_upload(account, "/user_uploads/2/ab/x.png")).rejects;
        await rejection.toBeInstanceOf(ApiError);
        stub_fetch_sequence([[404, {result: "error", msg: "", code: "BAD_REQUEST"}]]);
        await expect(get_upload(account, "/user_uploads/2/ab/x.png")).rejects.toMatchObject({
            code: "BAD_RESPONSE",
            http_status: 404,
        });
    });
});

describe("get_thumbnail_status", () => {
    it("tells whether an image has a thumbnail", async () => {
        const fetch_mock = stub_fetch_sequence([success({has_thumbnail: true})]);
        expect(await get_thumbnail_status(account, "2/4e/m2A3MSq/photo.png")).toBe(true);
        expect(requests_of(fetch_mock)).toEqual([
            {method: "GET", path: "/thumbnail/status/2/4e/m2A3MSq/photo.png", params: {}},
        ]);
    });
});

// A stand-in for XMLHttpRequest that records the request and lets
// the test answer it.
class FakeXMLHttpRequest extends EventTarget {
    static last: FakeXMLHttpRequest | undefined;
    readonly upload = new EventTarget();
    method = "";
    url = "";
    headers: Record<string, string> = {};
    body: FormData | undefined;
    status = 0;
    statusText = "";
    responseText = "";
    aborted = false;

    constructor() {
        super();
        FakeXMLHttpRequest.last = this;
    }

    open(method: string, url: string): void {
        this.method = method;
        this.url = url;
    }

    setRequestHeader(name: string, value: string): void {
        this.headers[name] = value;
    }

    send(body: FormData): void {
        this.body = body;
    }

    abort(): void {
        this.aborted = true;
        this.dispatchEvent(new Event("abort"));
    }

    respond(status: number, body: string, status_text = ""): void {
        this.status = status;
        this.statusText = status_text;
        this.responseText = body;
        this.dispatchEvent(new Event("load"));
    }
}

function progress_event(loaded: number, total: number, length_computable = true): Event {
    return Object.assign(new Event("progress"), {
        loaded,
        total,
        lengthComputable: length_computable,
    });
}

describe("upload_file", () => {
    function stub_xhr(): () => FakeXMLHttpRequest {
        FakeXMLHttpRequest.last = undefined;
        vi.stubGlobal("XMLHttpRequest", FakeXMLHttpRequest);
        return () => FakeXMLHttpRequest.last!;
    }

    const file = new File(["hello"], "notes.txt", {type: "text/plain"});

    it("posts the file and reports progress", async () => {
        const request = stub_xhr();
        const progress: number[] = [];
        const result = upload_file({
            account,
            file,
            on_progress(fraction) {
                progress.push(fraction);
            },
        });
        expect(request().method).toBe("POST");
        expect(request().url).toBe("/json/user_uploads");
        expect(request().headers["X-CSRFToken"]).toBe("test-csrf-token");
        expect(request().body?.get("file")).toBeInstanceOf(File);
        request().upload.dispatchEvent(progress_event(2, 4));
        request().upload.dispatchEvent(progress_event(0, 0));
        request().upload.dispatchEvent(progress_event(1, 4, false));
        request().respond(
            200,
            JSON.stringify({
                result: "success",
                msg: "",
                uri: "/user_uploads/2/ab/notes.txt",
                url: "/user_uploads/2/ab/notes.txt",
                filename: "notes.txt",
            }),
        );
        expect(await result).toEqual({url: "/user_uploads/2/ab/notes.txt", filename: "notes.txt"});
        expect(progress).toEqual([0.5]);
    });

    it("reports the server's error", async () => {
        const request = stub_xhr();
        const result = upload_file({account, file});
        const body = {result: "error", msg: "File too big", code: "BAD_REQUEST"};
        request().respond(400, JSON.stringify(body));
        await expect(result).rejects.toEqual(
            new ApiError({msg: "File too big", code: "BAD_REQUEST", http_status: 400, body}),
        );
    });

    it("reports a response that is not JSON", async () => {
        const request = stub_xhr();
        const result = upload_file({account, file});
        request().respond(502, "<html>", "Bad Gateway");
        await expect(result).rejects.toMatchObject({code: "BAD_RESPONSE", http_status: 502});
    });

    it("reports a network error", async () => {
        const request = stub_xhr();
        const result = upload_file({account, file});
        request().dispatchEvent(new Event("error"));
        await expect(result).rejects.toBeInstanceOf(TypeError);
    });

    it("stops when the signal aborts", async () => {
        const request = stub_xhr();
        const controller = new AbortController();
        const result = upload_file({account, file, signal: controller.signal});
        controller.abort();
        await expect(result).rejects.toMatchObject({name: "AbortError"});
        expect(request().aborted).toBe(true);
    });

    it("does not start with an aborted signal", async () => {
        const request = stub_xhr();
        const result = upload_file({account, file, signal: AbortSignal.abort()});
        await expect(result).rejects.toMatchObject({name: "AbortError"});
        expect(request().body).toBeUndefined();
    });
});
