import {afterEach, describe, expect, it, vi} from "vitest";

import {update_settings} from "../../src/api/settings.ts";
import {json_response} from "../fixtures/fetch.ts";
import {requests_of, stub_fetch_sequence, success} from "../fixtures/server_payloads.ts";

const account = {csrf_token: "test-csrf-token"};

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("update_settings", () => {
    it("sends the changed settings", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        await update_settings(account, {enter_sends: false});
        expect(requests_of(fetch_mock)).toEqual([
            {method: "PATCH", path: "/settings", params: {enter_sends: "false"}},
        ]);
    });

    it("sends changes one after another, also after a refused one", async () => {
        const answers: ((response: Response) => void)[] = [];
        vi.stubGlobal(
            "fetch",
            vi.fn(
                async () =>
                    new Promise<Response>((resolve) => {
                        answers.push(resolve);
                    }),
            ),
        );
        const first = update_settings(account, {enter_sends: false});
        const second = update_settings(account, {enter_sends: true});
        await vi.waitFor(() => {
            expect(answers).toHaveLength(1);
        });
        answers[0]!(json_response(400, {result: "error", msg: "Refused", code: "BAD_REQUEST"}));
        await expect(first).rejects.toThrow("Refused");
        await vi.waitFor(() => {
            expect(answers).toHaveLength(2);
        });
        answers[1]!(json_response(200, {result: "success", msg: ""}));
        await second;
    });
});
