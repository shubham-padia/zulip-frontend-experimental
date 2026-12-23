// What came of inviting users: how many were invited, the new
// invitation link, or what went wrong.

import "./invite_dialog.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect} from "solid-js";

import type {InvitationFailure} from "../api/invites.ts";
import {Button} from "../controls/button.tsx";
import {create_copied_state} from "../controls/copied_state.ts";
import {$t} from "../i18n.ts";
import {CheckIcon} from "../icons.tsx";

import {InviteFailureAdvice} from "./invite_advice.tsx";

type Invited = {kind: "invited"; count: number};
type CreatedLink = {kind: "link"; link: string};
type Failed = {
    kind: "error";
    message: string;
    // What the server says of each email, if it is about those.
    failure: InvitationFailure | undefined;
};
export type InviteResult = Invited | CreatedLink | Failed;

export function InviteResultBanner(props: {result: InviteResult}): JSX.Element {
    const {copied, copy} = create_copied_state();
    const invited = (): Invited | undefined => {
        const current = props.result;
        return current.kind === "invited" ? current : undefined;
    };
    const created_link = (): CreatedLink | undefined => {
        const current = props.result;
        return current.kind === "link" ? current : undefined;
    };
    const failed = (): Failed | undefined => {
        const current = props.result;
        return current.kind === "error" ? current : undefined;
    };

    let banner: HTMLElement | undefined;
    // The form may be scrolled down to its end.
    createEffect(
        () => props.result,
        () => {
            banner?.scrollIntoView?.({block: "nearest"});
        },
    );

    async function copy_link(link: string): Promise<void> {
        try {
            await copy(link);
        } catch {
            // Without clipboard access, the link stays shown to copy
            // by hand.
        }
    }

    return (
        <div
            ref={(element) => {
                banner = element;
            }}
            class={[
                "invite-banner",
                props.result.kind === "error" ? "invite-banner-error" : "invite-banner-success",
            ]}
            role={props.result.kind === "error" ? "alert" : "status"}
        >
            <Show when={invited()}>
                {(invited) => (
                    <p class="invite-banner-text">
                        {$t(
                            {
                                defaultMessage:
                                    "{N, plural, one {User invited successfully.} other {Users invited successfully.}}",
                            },
                            {N: invited().count},
                        )}
                    </p>
                )}
            </Show>
            <Show when={created_link()}>
                {(link) => (
                    <div class="invite-link-row">
                        <a
                            class="invite-link"
                            href={link().link}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            {link().link}
                        </a>
                        <Button
                            variant="primary"
                            class="invite-copy-link"
                            onClick={() => {
                                void copy_link(link().link);
                            }}
                        >
                            <Show when={copied()}>
                                <CheckIcon class="channels-overlay-create-icon" />
                            </Show>
                            {copied()
                                ? $t({defaultMessage: "Copied!"})
                                : $t({defaultMessage: "Copy link"})}
                        </Button>
                    </div>
                )}
            </Show>
            <Show when={failed()}>
                {(failed) => (
                    <>
                        <p class="invite-banner-text">{failed().message}</p>
                        <Show when={failed().failure}>
                            {(failure) => (
                                <>
                                    <ul class="invite-banner-list">
                                        <For each={failure().errors}>
                                            {([email, message]) => (
                                                <li>{`${email}: ${message}`}</li>
                                            )}
                                        </For>
                                    </ul>
                                    <InviteFailureAdvice failure={failure()} />
                                </>
                            )}
                        </Show>
                    </>
                )}
            </Show>
        </div>
    );
}
