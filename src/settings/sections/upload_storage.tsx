// How much of the organization's storage is used, and how much of it by
// the user's own files, with a warning when it is nearly full.

import "./upload_storage.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {ButtonLink} from "../../controls/button.tsx";
import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {is_organization_admin} from "../../state/permissions.ts";
import {$t_jsx, bold} from "../../t_jsx.tsx";
import {PLAN_TYPE_LIMITED, realm_plan_type} from "../realm_plan.ts";
import {SettingsBanner} from "../settings_controls.tsx";

import {bytes_to_size, is_nearly_full, percentage_used_space} from "./uploaded_files_data.ts";

type Storage = {
    // In bytes.
    space_used: number;
    own_space_used: number;
};

function StorageMeter(props: Storage & {quota: number}): JSX.Element {
    const {state} = use_app();
    const percent_of = (bytes: number): number =>
        Math.min(100, percentage_used_space(bytes, props.quota));
    // The files' own sizes may be newer than the total.
    const own_percent = (): number =>
        Math.min(percent_of(props.own_space_used), percent_of(props.space_used));
    return (
        <div
            class={[
                "upload-storage-meter",
                {
                    "upload-storage-meter-nearly-full": is_nearly_full(
                        props.space_used,
                        props.quota,
                    ),
                },
            ]}
            role="meter"
            aria-label={$t(
                {defaultMessage: "Storage of {organization}"},
                {organization: state.realm.realm_name},
            )}
            aria-valuemin="0"
            aria-valuemax="100"
            aria-valuenow={Math.round(percent_of(props.space_used))}
        >
            <div
                class="upload-storage-meter-others"
                style={{width: `${percent_of(props.space_used) - own_percent()}%`}}
            />
            <Show when={own_percent() > 0}>
                <div class="upload-storage-meter-own" style={{width: `${own_percent()}%`}} />
            </Show>
        </div>
    );
}

export function UploadStorage(
    props: Storage & {
        // Null for an organization without a limit.
        quota: number | null;
    },
): JSX.Element {
    const {state} = use_app();
    const organization = (): string => state.realm.realm_name;
    const used = (): string => bytes_to_size(props.space_used, true);
    return (
        <div class="upload-storage">
            <Show
                when={
                    props.quota !== null && is_nearly_full(props.space_used, props.quota)
                        ? {space_left: Math.max(0, props.quota - props.space_used)}
                        : undefined
                }
            >
                {(nearly_full) => (
                    <SettingsBanner variant="warning">
                        {$t(
                            {
                                defaultMessage:
                                    "{organization} has {space_left} left. When it is full, nobody can upload anything.",
                            },
                            {
                                organization: organization(),
                                space_left: bytes_to_size(nearly_full().space_left, true),
                            },
                        )}
                    </SettingsBanner>
                )}
            </Show>
            <div class="upload-storage-facts">
                <span class="upload-storage-total">
                    {props.quota === null
                        ? $t_jsx(
                              {defaultMessage: "<strong>{organization}</strong> {used} used"},
                              {strong: bold, organization: organization(), used: used()},
                          )
                        : $t_jsx(
                              {
                                  defaultMessage:
                                      "<strong>{organization}</strong> {used} of {quota} used",
                              },
                              {
                                  strong: bold,
                                  organization: organization(),
                                  used: used(),
                                  quota: bytes_to_size(props.quota, true),
                              },
                          )}
                </span>
                <span class="upload-storage-own">
                    {$t(
                        {defaultMessage: "{size} yours"},
                        {size: bytes_to_size(props.own_space_used, true)},
                    )}
                </span>
                <Show
                    when={
                        realm_plan_type(state.settings_data) === PLAN_TYPE_LIMITED &&
                        is_organization_admin(state)
                    }
                >
                    <ButtonLink variant="secondary" size="small" href="/upgrade/">
                        {$t({defaultMessage: "Upgrade"})}
                    </ButtonLink>
                </Show>
            </div>
            <Show when={props.quota}>
                {(quota) => (
                    <StorageMeter
                        space_used={props.space_used}
                        own_space_used={props.own_space_used}
                        quota={quota()}
                    />
                )}
            </Show>
        </div>
    );
}
