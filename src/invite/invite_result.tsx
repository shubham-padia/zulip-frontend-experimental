// What came of inviting users: how many were invited, the new
// invitation link, or what went wrong.

import "./invite_dialog.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect} from "solid-js";

import type {InvitationFailure} from "../api/invites.ts";
import {CopyField} from "../controls/copy_field.tsx";
import {$t} from "../i18n.ts";
import {SettingsBanner} from "../settings/settings_controls.tsx";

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

    return (
        <SettingsBanner
            ref={(element) => {
                banner = element;
            }}
            variant={props.result.kind === "error" ? "danger" : "success"}
            role={props.result.kind === "error" ? "alert" : "status"}
        >
            <div class="invite-banner">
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
                        <CopyField text={link().link} label={$t({defaultMessage: "Copy link"})}>
                            <a
                                class="invite-link"
                                href={link().link}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                {link().link}
                            </a>
                        </CopyField>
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
        </SettingsBanner>
    );
}
