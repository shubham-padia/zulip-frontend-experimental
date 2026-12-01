// Where the cursor of a textarea is drawn, for a typeahead that opens
// at the cursor as Zulip's does. This is the technique of the
// textarea-caret package (MIT) that the web app uses: a hidden copy
// of the field, styled the same, holds the text before the cursor
// and a marker whose place is the cursor's.

// The properties that change where text wraps and sits.
const copied_properties = [
    "direction",
    "boxSizing",
    "width",
    "height",
    "overflowX",
    "overflowY",
    "borderTopWidth",
    "borderRightWidth",
    "borderBottomWidth",
    "borderLeftWidth",
    "borderStyle",
    "paddingTop",
    "paddingRight",
    "paddingBottom",
    "paddingLeft",
    "fontStyle",
    "fontVariant",
    "fontWeight",
    "fontStretch",
    "fontSize",
    "fontSizeAdjust",
    "lineHeight",
    "fontFamily",
    "textAlign",
    "textTransform",
    "textIndent",
    "textDecoration",
    "letterSpacing",
    "wordSpacing",
    "tabSize",
] as const;

export type CaretCoordinates = {
    // From the field's top left corner, outside its border, in the
    // text's own scrolled frame: subtract the field's scroll offsets
    // for where it shows.
    top: number;
    left: number;
    // The line's height.
    height: number;
};

export function get_caret_coordinates(
    field: HTMLTextAreaElement,
    position: number,
): CaretCoordinates {
    const mirror = document.createElement("div");
    const computed = getComputedStyle(field);
    for (const property of copied_properties) {
        mirror.style[property] = computed[property];
    }
    mirror.style.position = "absolute";
    mirror.style.visibility = "hidden";
    mirror.style.top = "0";
    mirror.style.left = "-9999px";
    mirror.style.whiteSpace = "pre-wrap";
    mirror.style.overflowWrap = "break-word";
    // The copy grows with its text, so that the marker is never
    // scrolled out of it.
    mirror.style.height = "auto";
    mirror.style.overflowY = "hidden";
    mirror.textContent = field.value.slice(0, position);
    const marker = document.createElement("span");
    // The rest of the text, so that the line before the cursor wraps
    // as in the field.
    marker.textContent = field.value.slice(position) || ".";
    mirror.append(marker);
    document.body.append(mirror);
    const coordinates = {
        top: marker.offsetTop + Number.parseFloat(computed.borderTopWidth || "0"),
        left: marker.offsetLeft + Number.parseFloat(computed.borderLeftWidth || "0"),
        height: Number.parseFloat(computed.lineHeight) || marker.offsetHeight,
    };
    mirror.remove();
    return coordinates;
}
