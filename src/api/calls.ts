// The endpoints that create a call link for the compose box's call
// buttons, as zulip/zulip's compose_call_ui.ts calls them
// (Apache-2.0).

import * as z from "zod/mini";

import type {Account, Params} from "./client.ts";
import {api_request} from "./client.ts";

export type CallRequest =
    // POST /calls/zoom/create is not in the API documentation, but
    // the web app uses it, and the has_zoom_token event is
    // documented for it.
    | {provider: "zoom"; is_video_call: boolean}
    // From feature level 493.
    | {provider: "webex"}
    // From feature level 514.
    | {provider: "google_meet"}
    // voice_only is from feature level 337, below the client's
    // minimum.
    | {provider: "big_blue_button"; meeting_name: string; voice_only: boolean}
    // From feature level 460.
    | {provider: "constructor_groups"}
    // From feature level 465.
    | {provider: "nextcloud_talk"; room_name: string};

const call_response_schema = z.object({url: z.string()});

function call_endpoint(request: CallRequest): {
    method: "GET" | "POST";
    path: string;
    params: Params;
} {
    switch (request.provider) {
        case "zoom":
            return {
                method: "POST",
                path: "/calls/zoom/create",
                params: {is_video_call: request.is_video_call},
            };
        case "webex":
        case "google_meet":
            return {method: "POST", path: `/calls/${request.provider}/create`, params: {}};
        case "big_blue_button":
            return {
                method: "GET",
                path: "/calls/bigbluebutton/create",
                params: {meeting_name: request.meeting_name, voice_only: request.voice_only},
            };
        case "constructor_groups":
            return {method: "POST", path: "/calls/constructorgroups/create", params: {}};
    }
    return {
        method: "POST",
        path: "/calls/nextcloud_talk/create",
        params: {room_name: request.room_name},
    };
}

// The URL of a new call. Rejects with an ApiError, such as one with
// code INVALID_VIDEO_CALL_PROVIDER_TOKEN or UNKNOWN_ZOOM_USER.
export async function create_call(
    account: Account,
    request: CallRequest,
    signal?: AbortSignal,
): Promise<string> {
    const response = await api_request({
        account,
        ...call_endpoint(request),
        schema: call_response_schema,
        ...(signal !== undefined && {signal}),
    });
    return response.url;
}
