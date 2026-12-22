import type {Accessor, Setter} from "solid-js";
import {createSignal} from "solid-js";

// The value of a form field that edits something the server has. As a
// change from the server arrives, such as another administrator's, it
// shows in the field, unless the user has edited the field here.
export function create_form_value<T>(server_value: Accessor<T>): [Accessor<T>, Setter<T>] {
    let from_server: {value: T} | undefined;
    return createSignal<T>((shown?: T) => {
        const value = server_value();
        const is_edited = from_server !== undefined && shown !== from_server.value;
        from_server = {value};
        return is_edited && shown !== undefined ? shown : value;
    });
}
