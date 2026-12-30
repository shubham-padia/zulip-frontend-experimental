// The sign of a filter, in place of its operator: the channel's icon on
// its color, the pictures of people, or an icon of its own.

import "./filter_sign.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {ChannelTile} from "../channels/channel_tile.tsx";
import {ConversationPictures} from "../conversation_pictures.tsx";
import type {IconComponent} from "../icons.tsx";
import {
    AtSignIcon,
    AttachmentIcon,
    BellOffLineIcon,
    CalendarIcon,
    CheckLineIcon,
    FolderIcon,
    FollowLineIcon,
    HashtagIcon,
    ImageIcon,
    InboxIcon,
    LinkIcon,
    MailIcon,
    MegaphoneIcon,
    MessageSquareIcon,
    SearchIcon,
    SmileIcon,
    StarIcon,
    UnreadIcon,
    UnresolvedIcon,
    UserIcon,
} from "../icons.tsx";
import type {NarrowCanonicalTerm, SearchTermSuggestion} from "../narrow_terms.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel} from "../state/channel_info.ts";

import {term_user_ids} from "./term_labels.ts";

const operator_icons: Partial<Record<SearchTermSuggestion["operator"], IconComponent>> = {
    channel: HashtagIcon,
    channels: FolderIcon,
    topic: MessageSquareIcon,
    dm: MailIcon,
    "dm-including": MailIcon,
    sender: UserIcon,
    mentions: AtSignIcon,
    in: InboxIcon,
    near: MessageSquareIcon,
    id: MessageSquareIcon,
    with: MessageSquareIcon,
    date: CalendarIcon,
};

const operand_icons: Record<string, IconComponent> = {
    "is:dm": MailIcon,
    "is:starred": StarIcon,
    "is:mentioned": AtSignIcon,
    "is:followed": FollowLineIcon,
    "is:alerted": MegaphoneIcon,
    "is:unread": UnreadIcon,
    "is:muted": BellOffLineIcon,
    "is:resolved": CheckLineIcon,
    "-is:resolved": UnresolvedIcon,
    "has:link": LinkIcon,
    "has:image": ImageIcon,
    "has:attachment": AttachmentIcon,
    "has:reaction": SmileIcon,
};

function filter_icon(filter: SearchTermSuggestion): IconComponent {
    const name = `${filter.operator}:${filter.operand}`;
    return (
        (filter.negated ? operand_icons[`-${name}`] : undefined) ??
        operand_icons[name] ??
        operator_icons[filter.operator] ??
        SearchIcon
    );
}

export function FilterSign(props: {
    // The filter, or the operator to fill in.
    filter: SearchTermSuggestion & {term: NarrowCanonicalTerm | undefined};
    // The channel of a topic, if known.
    channel_id?: number | undefined;
}): JSX.Element {
    const {state} = use_app();
    const channel = createMemo(() => {
        const {term} = props.filter;
        const channel_id = term?.operator === "channel" ? term.operand : props.channel_id;
        return channel_id === undefined ? undefined : find_channel(state, channel_id);
    });
    const user_ids = (): readonly number[] | undefined => term_user_ids(props.filter.term);
    return (
        <span class="filter-sign" aria-hidden="true">
            <Show
                when={channel()}
                fallback={
                    <Show
                        when={user_ids()}
                        fallback={filter_icon(props.filter)({class: "filter-sign-icon"})}
                    >
                        {(ids) => (
                            <ConversationPictures class="filter-sign-pictures" user_ids={ids()} />
                        )}
                    </Show>
                }
            >
                {(info) => <ChannelTile class="filter-sign-tile" channel={info()} />}
            </Show>
        </span>
    );
}
