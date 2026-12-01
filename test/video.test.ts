import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { Client } from 'undici';
import type { Dispatcher } from 'undici';
import TAKAPI from '../lib/api.js';
import { APIAuthCertificate } from '../lib/auth.js';
import { encodeFeedURL, decodeFeedURL } from '../lib/utils/video.js';

type RequestArgs = Parameters<Client['request']>[0];

// oxlint-disable-next-line typescript/unbound-method
const originalRequest = Client.prototype.request;

function mockResponse(body: unknown): Dispatcher.ResponseData {
    return {
        statusCode: 200,
        headers: { 'content-type': 'application/json' },
        body: Readable.from([Buffer.from(JSON.stringify(body))]),
        trailers: {}
    } as unknown as Dispatcher.ResponseData;
}

const URLS: Array<[string, string]> = [
    ['https://media.example.com/stream/index.m3u8', 'https://media.example.com:443/stream/index.m3u8'],
    ['https://media.example.com:9997/stream/index.m3u8', 'https://media.example.com:9997/stream/index.m3u8'],
    ['https://user:pass@media.example.com/index.m3u8?token=a%2Fb&c=d', 'https://user:pass@media.example.com:443/index.m3u8%3Ftoken=a%252Fb&c=d'],
    ['rtsp://media.example.com/stream', 'rtsp://media.example.com:554/stream'],
    ['http://[::1]/stream', 'http://[::1]:80/stream'],
    ['srt://media.example.com:8890?streamid=read:stream', 'srt://media.example.com:8890/%3Fstreamid=read:stream'],
    ['srt://media.example.com:8890?streamid=#!::r=stream', 'srt://media.example.com:8890/%3Fstreamid=%23!::r=stream'],
    ['udp://239.1.1.1:1234', 'udp://239.1.1.1:1234'],
    ['239.1.1.1', '239.1.1.1'],
];

test('encodeFeedURL makes the port explicit and escapes the query into the path', () => {
    for (const [input, encoded] of URLS) {
        assert.equal(encodeFeedURL(input), encoded);
        assert.equal(encodeFeedURL(encoded), encoded, 'idempotent');
    }
});

test('decodeFeedURL restores the query', () => {
    assert.equal(decodeFeedURL('srt://media.example.com:8890/%3Fstreamid=%23!::r=stream'), 'srt://media.example.com:8890?streamid=#!::r=stream');
    assert.equal(decodeFeedURL('https://media.example.com:443/index.m3u8%3Ftoken=a%252Fb&c=d'), 'https://media.example.com:443/index.m3u8?token=a%2Fb&c=d');
    assert.equal(decodeFeedURL('srt://media.example.com:8890?streamid=read:a%3Fb'), 'srt://media.example.com:8890?streamid=read:a%3Fb');
    assert.equal(decodeFeedURL('https://media.example.com/index.m3u8'), 'https://media.example.com/index.m3u8');
});

test('Video.create encodes feeds on write and decodes on read', async () => {
    const requests: RequestArgs[] = [];

    Client.prototype.request = async function(opts: RequestArgs): Promise<Dispatcher.ResponseData> {
        requests.push(opts);

        if (opts.method === 'POST') return mockResponse({});

        return mockResponse({
            uuid: 'conn',
            active: true,
            alias: 'Feed',
            feeds: [{ uuid: 'feed', active: true, alias: 'Feed', url: 'srt://media.example.com:8890/%3Fstreamid=read:stream' }]
        });
    };

    try {
        const api = new TAKAPI(new URL('https://tak.example.com:8443'), new APIAuthCertificate('cert', 'key'));

        const conn = await api.Video.create({
            uuid: 'conn',
            active: true,
            alias: 'Feed',
            feeds: [{ uuid: 'feed', active: true, alias: 'Feed', url: 'srt://media.example.com:8890?streamid=read:stream' }]
        });

        assert.equal(typeof requests[0].body, 'string');
        const body = JSON.parse(requests[0].body as string) as { videoConnections: Array<{ feeds: unknown[] }> };
        assert.deepEqual(body.videoConnections[0].feeds, [{
            ignoreEmbeddedKLV: 'false',
            networkTimeout: '5000',
            rtspReliable: '0',
            uuid: 'feed',
            active: true,
            alias: 'Feed',
            url: 'srt://media.example.com:8890/%3Fstreamid=read:stream'
        }]);

        assert.equal(conn.feeds[0].url, 'srt://media.example.com:8890?streamid=read:stream');
    } finally {
        Client.prototype.request = originalRequest;
    }
});
