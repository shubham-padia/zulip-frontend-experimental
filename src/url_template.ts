// RFC 6570 URL templates, as the uri-template-lite library (MIT)
// that zulip/zulip's web app uses for linkifiers and code
// playgrounds: expanding a template with values, and matching a URL
// against it to find the values that would expand to it.

export type TemplateValue = string | readonly string[];
export type TemplateValues = Record<string, TemplateValue | undefined>;

const separators: Record<string, string> = {"": ",", "+": ",", "#": ",", "?": "&"};
const expression_re = /\{([#&+./;?]?)((?:[-\w%.]+(\*|:\d+)?(?:,|(?=\})))+)\}/g;
const parse_re = new RegExp(String.raw`${expression_re.source}|.[^{]*?`, "g");

function separator_for(operator: string): string {
    return separators[operator] ?? operator;
}

// As encodeURIComponent, with the reserved characters that it skips
// escaped too.
function encode_normal(value: string): string {
    return encodeURIComponent(value.toWellFormed()).replaceAll(
        /[!'()]/g,
        (char) => `%${(char.codePointAt(0) ?? 0).toString(16).toUpperCase()}`,
    );
}

// Leaves reserved characters and percent-encoded triplets as they
// are.
function encode_reserved(value: string): string {
    return encodeURI(value.toWellFormed()).replaceAll(/%25([\da-f]{2})/gi, "%$1");
}

function decode(value: string): string {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

function escape_regex(text: string): string {
    return text.replaceAll(/[$-/?[-^{|}]/g, String.raw`\$&`);
}

export function expand_url_template(template: string, values: TemplateValues): string {
    return template.replaceAll(expression_re, (_whole, operator: string, names: string) => {
        const separator = separator_for(operator);
        const named = separator === ";" || separator === "&";
        const encode = operator !== "" && separator === "," ? encode_reserved : encode_normal;
        const parts: string[] = [];
        for (const variable of names.split(",")) {
            const [name = "", modifier] = variable.split(/[*:]/, 2);
            const value = values[name];
            if (value === undefined) {
                continue;
            }
            let text: string;
            if (typeof value === "string") {
                text = encode(
                    modifier === undefined || modifier === ""
                        ? value
                        : [...value].slice(0, Number(modifier)).join(""),
                );
            } else {
                if (value.length === 0) {
                    continue;
                }
                const joiner =
                    modifier === undefined ? "," : named ? `${separator}${name}=` : separator;
                text = value.map((item) => encode(item)).join(joiner);
            }
            parts.push(
                named ? `${name}${text !== "" || separator === "&" ? `=${text}` : ""}` : text,
            );
        }
        if (parts.length === 0) {
            return "";
        }
        const expanded = parts.join(separator);
        return operator === "+" ? expanded : operator + expanded;
    });
}

type VariableReader = {name: string; split_on: string; as_list: boolean};

export type UrlTemplate = {
    expand: (values: TemplateValues) => string;
    // The values that expand to the URL, or null if none do.
    match: (url: string) => Record<string, TemplateValue> | null;
};

export function compile_url_template(template: string): UrlTemplate {
    let position = 0;
    // The group that a variable with a prefix length captured, for
    // a later use of the same variable to match the same text.
    const captured_groups = new Map<string, string>();
    const readers: VariableReader[] = [];
    const source = template.replaceAll(
        parse_re,
        (whole, operator: string | undefined, names: string | undefined) => {
            if (names === undefined || operator === undefined) {
                return escape_regex(whole);
            }
            const separator = separator_for(operator);
            const named = separator === ";" || separator === "&";
            return names
                .split(",")
                .map((variable, index) => {
                    const [name = "", modifier] = variable.split(/[*:]/, 2);
                    let group = `${captured_groups.get(name) ?? "("}.*?)`;
                    position += 1;
                    if (modifier !== undefined && modifier !== "") {
                        group = `((?:%..|.){1,${modifier}})`;
                        captured_groups.set(name, `(\\${position}`);
                    }
                    readers.push({
                        name,
                        // As the library, an exploded list splits
                        // on commas.
                        split_on:
                            modifier === undefined || modifier === ""
                                ? ","
                                : named
                                  ? `${separator}${name}=`
                                  : separator,
                        as_list: modifier === "",
                    });
                    const prefix = escape_regex(
                        index === 0 ? (operator === "+" ? "" : operator) : separator,
                    );
                    const expression =
                        prefix + (named ? `${escape_regex(name)}(?:=${group})?` : group);
                    return modifier === "" ? `(?:${expression})?` : expression;
                })
                .join("");
        },
    );
    const regex = new RegExp(`^${source}$`);
    return {
        expand: (values) => expand_url_template(template, values),
        match(url) {
            const match = regex.exec(url);
            if (match === null) {
                return null;
            }
            const values: Record<string, TemplateValue> = {};
            for (const [index, reader] of readers.entries()) {
                const parts = (match[index + 1] ?? "")
                    .split(reader.split_on)
                    .map((part) => decode(part));
                values[reader.name] = reader.as_list || parts.length > 1 ? parts : (parts[0] ?? "");
            }
            return values;
        },
    };
}
