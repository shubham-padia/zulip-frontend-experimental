/*
Types for the parts of Zulip's fork of marked that this client
uses. Adapted from zulip/zulip's web/third/marked/lib/marked.d.cts,
with only the parts of re2js's types that the linkifiers need.
*/

declare class Renderer {
    code: (code: string) => string;
    link: (href: string, title: string, text: string) => string;
    br: () => string;
}

declare namespace marked {
    type RegExpOrStub =
        | RegExp
        | {
              exec(string: string): RegExpExecArray | null;
          };

    type LinkifierMatcher = {
        find: () => boolean;
        start: (group: number) => number;
        end: (group: number) => number;
        group: (group: number) => string;
        groupCount: () => number;
        // Ours, for linkifierHandler: the URL that the match links to.
        url: () => string;
    };

    type LinkifierRegex = {matcher: (text: string) => LinkifierMatcher};

    type ParseOptions = {
        get_linkifier_regexes: () => LinkifierRegex[];
        linkifierHandler: (regex: LinkifierRegex, matcher: LinkifierMatcher) => string;
        emojiHandler: (emoji_name: string) => string;
        unicodeEmojiHandler: (unicode_emoji: string) => string;
        streamHandler: (stream_name: string) => string | undefined;
        streamTopicHandler: (stream_name: string, topic: string) => string | undefined;
        streamTopicMessageHandler: (
            stream_name: string,
            topic: string,
            message_id: number,
        ) => string | undefined;
        texHandler: (tex: string, fullmatch: string) => string;
        timestampHandler: (time_string: string) => string;
        gfm: boolean;
        tables: boolean;
        breaks: boolean;
        pedantic: boolean;
        sanitize: boolean;
        smartLists: boolean;
        smartypants: boolean;
        zulip: boolean;
        renderer: Renderer;
        preprocessors: ((src: string) => string)[];
    };

    type MarkedOptions = ParseOptions & {
        userMentionHandler: (mention: string, silently: boolean) => string | undefined;
        groupMentionHandler: (name: string, silently: boolean) => string | undefined;
        silencedMentionHandler: (quote: string) => string;
    };
}

declare const marked: {
    (src: string, opt: marked.MarkedOptions): string;
    Lexer: {
        rules: {
            tables: Record<string, marked.RegExpOrStub>;
        };
    };
    InlineLexer: {
        rules: {
            zulip: Record<string, marked.RegExpOrStub>;
        };
    };
    Renderer: typeof Renderer;
    stashHtml: (html: string, safe: boolean) => string;
};

export default marked;
export type LinkifierMatcher = marked.LinkifierMatcher;
export type LinkifierRegex = marked.LinkifierRegex;
export type MarkedOptions = marked.MarkedOptions;
export type RegExpOrStub = marked.RegExpOrStub;
