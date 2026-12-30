// Lucide line icons (see THIRDPARTY) as DOM elements, for controls
// added to server-rendered content, which is built outside Solid.
// They match src/icons.tsx: they take the text color and are hidden
// from screen readers.

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

type Shape = {tag: "path" | "rect" | "circle"; attributes: Record<string, string>};

function lucide_icon(icon_class: string, shapes: Shape[]): SVGSVGElement {
    const svg = document.createElementNS(SVG_NAMESPACE, "svg");
    const svg_attributes = {
        class: `content-icon ${icon_class}`,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "1.8",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "aria-hidden": "true",
    };
    for (const [name, value] of Object.entries(svg_attributes)) {
        svg.setAttribute(name, value);
    }
    for (const {tag, attributes} of shapes) {
        const shape = document.createElementNS(SVG_NAMESPACE, tag);
        for (const [name, value] of Object.entries(attributes)) {
            shape.setAttribute(name, value);
        }
        svg.append(shape);
    }
    return svg;
}

const path = (d: string): Shape => ({tag: "path", attributes: {d}});

export function copy_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-copy", [
        {tag: "rect", attributes: {x: "8", y: "8", width: "14", height: "14", rx: "2"}},
        path("M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"),
    ]);
}

export function check_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-check", [path("M20 6 9 17l-5-5")]);
}

export function close_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-close", [path("M18 6 6 18M6 6l12 12")]);
}

export function chevron_down_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-chevron-down", [path("m6 9 6 6 6-6")]);
}

export function chevron_right_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-chevron-right", [path("m9 18 6-6-6-6")]);
}

export function external_link_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-external-link", [
        path("M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"),
    ]);
}

export function download_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-download", [
        path("M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"),
    ]);
}

const FILE_OUTLINE =
    "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7ZM14 2v4a2 2 0 0 0 2 2h4";

export function file_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-file", [path(FILE_OUTLINE)]);
}

export function file_text_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-file-text", [
        path(FILE_OUTLINE),
        path("M10 9H8M16 13H8M16 17H8"),
    ]);
}

export function file_spreadsheet_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-file-spreadsheet", [
        path(FILE_OUTLINE),
        path("M8 13h2M14 13h2M8 17h2M14 17h2"),
    ]);
}

export function file_slides_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-file-slides", [
        path("M2 3h20M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3M7 21l5-5 5 5"),
    ]);
}

export function file_archive_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-file-archive", [
        path(FILE_OUTLINE),
        path("M10 12v-1M10 18v-2M10 7V6"),
        {tag: "circle", attributes: {cx: "10", cy: "20", r: "2"}},
    ]);
}

export function clock_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-clock", [
        {tag: "circle", attributes: {cx: "12", cy: "12", r: "10"}},
        path("M12 6v6l4 2"),
    ]);
}

export function pencil_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-pencil", [
        path(
            "M21.17 6.81a1 1 0 0 0-3.98-3.98L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5zM15 5l4 4",
        ),
    ]);
}

export function bot_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-bot", [
        path("M12 8V4H8"),
        {tag: "rect", attributes: {width: "16", height: "12", x: "4", y: "8", rx: "2"}},
        path("M2 14h2M20 14h2M15 13v2M9 13v2"),
    ]);
}

export function log_in_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-log-in", [
        path("m10 17 5-5-5-5M15 12H3M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"),
    ]);
}

export function image_off_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-image-off", [
        path("m2 2 20 20M10.41 10.41a2 2 0 1 1-2.83-2.83M13.5 13.5 6 21M18 12l3 3"),
        path(
            "M3.59 3.59A2 2 0 0 0 3 5v14a2 2 0 0 0 2 2h14a2 2 0 0 0 1.41-.59M21 15V5a2 2 0 0 0-2-2H9",
        ),
    ]);
}

export function message_square_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-message-square", [
        path("M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"),
    ]);
}

export function hash_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-hashtag", [
        {
            tag: "path",
            attributes: {
                fill: "currentColor",
                stroke: "none",
                d: "M9.35 1.52a1.93 1.93 0 0 1 1.69 2.17l-0.36 2.89h3.85l0.49-3.37a1.93 1.93 0 1 1 3.85 0.48l-0.36 2.89h2.05a1.93 1.93 0 1 1 0 3.86H18.03l-0.36 3.13h2.05a1.93 1.93 0 1 1 0 3.86h-2.53l-0.49 3.37a1.93 1.93 0 1 1-3.85-0.48l0.36-2.89H9.35l-0.48 3.37a1.93 1.93 0 1 1-3.86-0.48l0.37-2.89H3.45a1.93 1.93 0 1 1 0-3.86h2.41l0.36-3.13H4.29a1.93 1.93 0 1 1 0-3.86h2.53L7.18 3.21a1.93 1.93 0 0 1 2.17-1.69zM10.2 10.44l-0.37 3.13h3.86l0.36-3.13z",
            },
        },
    ]);
}

export function lock_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-lock", [
        {tag: "rect", attributes: {width: "14", height: "10", x: "5", y: "11", rx: "2.5"}},
        path("M8 11V7.5a4 4 0 0 1 8 0V11"),
    ]);
}

export function globe_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-globe", [
        {tag: "circle", attributes: {cx: "12", cy: "12", r: "10"}},
        path("M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20"),
    ]);
}

export function archive_icon(): SVGSVGElement {
    return lucide_icon("zulip-icon-archive", [
        {tag: "rect", attributes: {x: "2", y: "3", width: "20", height: "5", rx: "1"}},
        path("M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4"),
    ]);
}
