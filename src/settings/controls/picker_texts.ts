import {createSignal} from "solid-js";

export type PickerTexts = {
    on_text_change: (name: string) => (has_text: boolean) => void;
    any: () => boolean;
};

// Tracks which pickers of a form have text that is not a pill yet:
// while any has, the form cannot be saved, so that no choice that the
// user started is lost.
export function create_picker_texts(): PickerTexts {
    const [texts, set_texts] = createSignal<Record<string, boolean>>({});
    return {
        on_text_change: (name) => (has_text) => {
            set_texts((all) => ({...all, [name]: has_text}));
        },
        any: () => Object.values(texts()).some(Boolean),
    };
}
