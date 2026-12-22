// POST /zcommand, which is not in the API documentation: the web app
// sends it the compose box's commands that change a setting
// (zcommand.ts, Apache-2.0).

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";

// The server's words about what it did, in Markdown and in English.
export async function send_zcommand(account: Account, command: string): Promise<string> {
    const {msg} = await api_request({
        account,
        method: "POST",
        path: "/zcommand",
        params: {command},
        schema: z.object({msg: z.string()}),
    });
    return msg;
}
