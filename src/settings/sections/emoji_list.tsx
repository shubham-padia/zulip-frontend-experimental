// The organization's custom emoji as tiles, of which the user can
// choose several to deactivate them together.

import "./emoji_list.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {$t} from "../../i18n.ts";
import {InfoIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import type {RealmEmoji} from "../../state/types.ts";
import {LazyRows} from "../../views/lazy_rows.tsx";

import {can_deactivate_custom_emoji} from "./emoji_permissions.ts";

// The tiles are drawn in groups as the user scrolls. A multiple of
// the number of columns.
const GROUP_SIZE = 12;

type EmojiGroup = {index: number; emoji: readonly RealmEmoji[]};

export function EmojiName(props: {name: string}): JSX.Element {
    return (
        <>
            <span class="emoji-name-colon">:</span>
            {props.name}
            <span class="emoji-name-colon">:</span>
        </>
    );
}

function TileContent(props: {emoji: RealmEmoji; overrides_default: boolean}): JSX.Element {
    const {state} = use_app();
    const author = (): string => {
        const {author_id} = props.emoji;
        if (author_id === state.current_user_id) {
            return $t({defaultMessage: "You"});
        }
        const user = author_id === null ? undefined : state.users[author_id];
        return user?.full_name ?? $t({defaultMessage: "Unknown author"});
    };
    const warning = (): string =>
        $t({
            defaultMessage: "This custom emoji overrides a default emoji with the same name.",
        });
    return (
        <>
            <img class="emoji-tile-image" src={props.emoji.source_url} alt="" loading="lazy" />
            <span class="emoji-tile-text">
                <span class="emoji-tile-heading">
                    <span
                        dir="ltr"
                        class="emoji-tile-name"
                        data-tooltip={props.emoji.name}
                        data-tooltip-truncated=""
                    >
                        <EmojiName name={props.emoji.name} />
                    </span>
                    <Show when={props.overrides_default}>
                        <span
                            class="emoji-tile-override"
                            data-tooltip={warning()}
                            aria-label={warning()}
                            role="img"
                        >
                            <InfoIcon class="emoji-tile-override-icon" />
                        </span>
                    </Show>
                </span>
                <span dir="auto" class="emoji-tile-author">
                    {author()}
                </span>
            </span>
        </>
    );
}

export function EmojiList(props: {
    emoji: readonly RealmEmoji[];
    is_default_emoji: (name: string) => boolean;
    // Whether the tiles show what is chosen.
    is_choosing: boolean;
    is_chosen: (emoji: RealmEmoji) => boolean;
    // While the chosen ones are being deactivated.
    is_busy: boolean;
    on_choose: (emoji: RealmEmoji, chosen: boolean) => void;
}): JSX.Element {
    const {state} = use_app();
    const groups = createMemo(() => {
        const result: EmojiGroup[] = [];
        for (let start = 0; start < props.emoji.length; start += GROUP_SIZE) {
            result.push({
                index: result.length,
                emoji: props.emoji.slice(start, start + GROUP_SIZE),
            });
        }
        return result;
    });
    return (
        <div
            class={["emoji-list", {"emoji-list-choosing": props.is_choosing}]}
            role="group"
            aria-label={$t({defaultMessage: "Custom emoji"})}
        >
            <LazyRows
                each={groups()}
                row_key={(group) => group.index}
                row_height={(group) => group.emoji.length}
            >
                {(group) => (
                    <div class="emoji-tiles">
                        <For each={group().emoji} keyed={(emoji) => emoji.id}>
                            {(emoji) => (
                                <Show
                                    when={can_deactivate_custom_emoji(state, emoji())}
                                    fallback={
                                        <a
                                            class="emoji-tile emoji-tile-fixed"
                                            data-emoji-name={emoji().name}
                                            href={emoji().source_url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                        >
                                            <TileContent
                                                emoji={emoji()}
                                                overrides_default={props.is_default_emoji(
                                                    emoji().name,
                                                )}
                                            />
                                        </a>
                                    }
                                >
                                    <label
                                        class={[
                                            "emoji-tile",
                                            {"emoji-tile-chosen": props.is_chosen(emoji())},
                                        ]}
                                        data-emoji-name={emoji().name}
                                    >
                                        <TileContent
                                            emoji={emoji()}
                                            overrides_default={props.is_default_emoji(emoji().name)}
                                        />
                                        <input
                                            type="checkbox"
                                            class="field-checkbox emoji-tile-checkbox"
                                            checked={props.is_chosen(emoji())}
                                            disabled={props.is_busy}
                                            onChange={(event) => {
                                                props.on_choose(
                                                    emoji(),
                                                    event.currentTarget.checked,
                                                );
                                            }}
                                        />
                                    </label>
                                </Show>
                            )}
                        </For>
                    </div>
                )}
            </LazyRows>
        </div>
    );
}
