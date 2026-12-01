import { randomUUID } from 'node:crypto';

const FEED_DEFAULT_PORTS: Record<string, string> = {
    http: '80',
    https: '443',
    rtsp: '554',
    rtsps: '322',
    rtmp: '1935',
    rtmps: '443',
};

/**
 * TAK Server derives the legacy feed list (/Marti/vcm) used by ATAK & iTAK from the
 * scheme, host, port & decoded path of the feed URL. A missing port is reported as -1
 * and the query string is dropped, so the port is made explicit and the query is
 * escaped into the path.
 */
export function encodeFeedURL(url: string): string {
    const parsed = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)(.*)$/i.exec(url);
    if (!parsed) return url;

    const scheme = parsed[1];
    let authority = parsed[2];
    const rest = parsed[3];

    const port = FEED_DEFAULT_PORTS[scheme.toLowerCase()];
    const host = authority.slice(authority.lastIndexOf('@') + 1);
    if (host && port && !/:\d+$/.test(host)) authority += `:${port}`;

    const q = rest.indexOf('?');
    if (q === -1) return `${scheme}://${authority}${rest}`;

    const query = rest.slice(q)
        .replaceAll('%', '%25')
        .replaceAll('#', '%23')
        .replaceAll('?', '%3F');

    return `${scheme}://${authority}${rest.slice(0, q) || '/'}${query}`;
}

/**
 * Reverse the query escaping applied by encodeFeedURL
 */
export function decodeFeedURL(url: string): string {
    if (url.includes('?')) return url;

    const q = url.indexOf('%3F');
    if (q === -1) return url;

    let base = url.slice(0, q);
    if (/^[a-z][a-z0-9+.-]*:\/\/[^/]*\/$/i.test(base)) base = base.slice(0, -1);

    const query = url.slice(q)
        .replaceAll('%3F', '?')
        .replaceAll('%23', '#')
        .replaceAll('%25', '%');

    return base + query;
}

export function encodeFeed<T extends { uuid?: string, url: string }>(feed: T): T & {
    uuid: string;
    ignoreEmbeddedKLV: string;
    networkTimeout: string;
    rtspReliable: string;
} {
    return {
        ignoreEmbeddedKLV: 'false',
        networkTimeout: '5000',
        rtspReliable: '0',
        ...feed,
        uuid: feed.uuid || randomUUID(),
        url: encodeFeedURL(feed.url),
    };
}

export function decodeConnection<T extends { feeds: Array<{ url: string }> }>(connection: T): T {
    for (const feed of connection.feeds) {
        if (feed.url) feed.url = decodeFeedURL(feed.url);
    }

    return connection;
}
