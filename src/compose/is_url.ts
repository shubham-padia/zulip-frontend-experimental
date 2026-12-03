// Loosely checks that text is a URL, as the is-url package (MIT)
// that zulip/zulip's compose_paste.ts uses.

// A URL must match the first pattern, and then the second or third.
// The two levels of patterns avoid slow backtracking.
const protocol_and_domain_re = /^(?:\w+:)?\/\/(\S+)$/;
const localhost_domain_re = /^localhost[:?\d]*(?:[^:?\d]\S*)?$/;
const non_localhost_domain_re = /^[^\s.]+\.\S{2,}$/;

export function is_url(text: string): boolean {
    const everything_after_protocol = protocol_and_domain_re.exec(text)?.[1];
    if (everything_after_protocol === undefined) {
        return false;
    }
    return (
        localhost_domain_re.test(everything_after_protocol) ||
        non_localhost_domain_re.test(everything_after_protocol)
    );
}
