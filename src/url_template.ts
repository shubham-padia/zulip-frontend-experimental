// Expands RFC 6570 URI templates with string values, as the
// uri-template-lite package does for zulip/zulip's web app, such as
// a code playground's "https://play.example.com/?code={code}".

type Operator = {
    first: string;
    separator: string;
    // Whether each value comes as "name=value".
    named: boolean;
    // What follows a named variable whose value is empty.
    if_empty: string;
    // Whether reserved characters and percent-encoded triplets stay
    // as they are.
    allow_reserved: boolean;
};

const OPERATORS: Record<string, Operator> = {
    "": {first: "", separator: ",", named: false, if_empty: "", allow_reserved: false},
    "+": {first: "", separator: ",", named: false, if_empty: "", allow_reserved: true},
    "#": {first: "#", separator: ",", named: false, if_empty: "", allow_reserved: true},
    ".": {first: ".", separator: ".", named: false, if_empty: "", allow_reserved: false},
    "/": {first: "/", separator: "/", named: false, if_empty: "", allow_reserved: false},
    ";": {first: ";", separator: ";", named: true, if_empty: "", allow_reserved: false},
    "?": {first: "?", separator: "&", named: true, if_empty: "=", allow_reserved: false},
    "&": {first: "&", separator: "&", named: true, if_empty: "=", allow_reserved: false},
};

const UNRESERVED = /^[\w.~-]$/;
const RESERVED = /^[:/?#[\]@!$&'()*+,;=]$/;
const PERCENT_TRIPLET = /^%[\dA-Fa-f]{2}/;

function encode(value: string, allow_reserved: boolean): string {
    let result = "";
    let index = 0;
    for (const character of value) {
        if (
            UNRESERVED.test(character) ||
            (allow_reserved &&
                (RESERVED.test(character) ||
                    (character === "%" && PERCENT_TRIPLET.test(value.slice(index)))))
        ) {
            result += character;
        } else {
            try {
                result += encodeURIComponent(character).replaceAll(
                    /[!'()*]/g,
                    (reserved) => `%${reserved.codePointAt(0)!.toString(16).toUpperCase()}`,
                );
            } catch {
                // A lone surrogate, which has no UTF-8 encoding.
                result += "%EF%BF%BD";
            }
        }
        index += character.length;
    }
    return result;
}

function expand_expression(expression: string, values: Record<string, string>): string {
    const operator_character = /^[+#./;?&]/.test(expression) ? expression[0]! : "";
    const operator = OPERATORS[operator_character]!;
    const parts: string[] = [];
    for (const variable of expression.slice(operator_character.length).split(",")) {
        const match = /^([^:*]*)(?::(\d+)|\*)?$/.exec(variable);
        const name = match?.[1] ?? variable;
        let value = values[name];
        if (value === undefined) {
            continue;
        }
        if (match?.[2] !== undefined) {
            value = [...value].slice(0, Number(match[2])).join("");
        }
        const encoded = encode(value, operator.allow_reserved);
        if (!operator.named) {
            parts.push(encoded);
        } else if (encoded === "") {
            parts.push(name + operator.if_empty);
        } else {
            parts.push(`${name}=${encoded}`);
        }
    }
    return parts.length === 0 ? "" : operator.first + parts.join(operator.separator);
}

export function expand_url_template(template: string, values: Record<string, string>): string {
    return template.replaceAll(/\{([^{}]*)\}/g, (_expression, expression: string) =>
        expand_expression(expression, values),
    );
}
