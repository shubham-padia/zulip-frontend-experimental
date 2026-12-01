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
