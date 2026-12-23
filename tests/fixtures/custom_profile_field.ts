import type {CustomProfileField} from "../../src/state/types.ts";

// A short text field that the user card does not show.
export function make_custom_profile_field(
    fields: Partial<CustomProfileField> & {id: number},
): CustomProfileField {
    return {
        type: 1,
        order: fields.id,
        name: `Field ${fields.id}`,
        hint: "",
        field_data: "",
        display_in_profile_summary: false,
        required: false,
        editable_by_user: true,
        use_for_user_matching: false,
        ...fields,
    };
}
