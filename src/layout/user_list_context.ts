// Opens the list of users from the views beside it.

import {createContext, useContext} from "solid-js";
import type {Accessor} from "solid-js";

// Undefined where the organization or the user has no such list.
type OpenUserList = Accessor<(() => void) | undefined>;

export const UserListContext = createContext<OpenUserList>(() => undefined);

export function use_open_user_list(): OpenUserList {
    return useContext(UserListContext);
}
