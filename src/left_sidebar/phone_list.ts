// Which list a phone's Channels tab shows, across reloads.

import type {Accessor} from "solid-js";
import {createSignal} from "solid-js";
import * as z from "zod/mini";

import {load_saved, save} from "../storage/local_storage.ts";

const phone_list_schema = z.enum(["channels", "direct_messages"]);
export type PhoneList = z.infer<typeof phone_list_schema>;

const PHONE_LIST_KEY = "zulip_new_frontend.phone_list";

export function create_phone_list(): [Accessor<PhoneList>, (list: PhoneList) => void] {
    const [list, set_list] = createSignal<PhoneList>(
        load_saved(PHONE_LIST_KEY, phone_list_schema) ?? "channels",
    );
    return [
        list,
        (new_list) => {
            set_list(new_list);
            save(PHONE_LIST_KEY, new_list);
        },
    ];
}
