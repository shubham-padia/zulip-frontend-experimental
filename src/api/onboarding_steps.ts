// POST /users/me/onboarding_steps: marks a one-time notice as seen.
// See https://zulip.com/api/mark-as-read-onboarding-step for the
// request, and one_time_notices in the state for the notices left.

import * as z from "zod/mini";

import type {Account} from "./client.ts";
import {api_request} from "./client.ts";

export async function mark_onboarding_step_as_read(options: {
    account: Account;
    onboarding_step: string;
    // For the welcome video only: when Welcome Bot reminds the user
    // to watch it.
    reminder_delay_seconds: number | undefined;
    signal?: AbortSignal;
}): Promise<void> {
    await api_request({
        account: options.account,
        method: "POST",
        path: "/users/me/onboarding_steps",
        params: {
            onboarding_step: options.onboarding_step,
            schedule_navigation_tour_video_reminder_delay: options.reminder_delay_seconds,
        },
        schema: z.object({}),
        ...(options.signal !== undefined && {signal: options.signal}),
    });
}
