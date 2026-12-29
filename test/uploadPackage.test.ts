import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { FormData, Pool, Response } from 'undici';
import type { IncomingHttpHeaders } from 'node:http';
import type { Dispatcher } from 'undici';
import TAKAPI from '../lib/api.js';
import { APIAuthCertificate, APIAuthPassword, APIAuthToken } from '../lib/auth.js';
import { text } from 'node:stream/consumers';
import { typed } from '../lib/utils/typed.js';

type RequestArgs = Parameters<Pool['request']>[0];

// oxlint-disable-next-line typescript/unbound-method
const originalRequest = Pool.prototype.request;
type ErrorWithCode = Error & { code?: string };

function mockRequest(): { captured: () => RequestArgs } {
    let captured: RequestArgs | undefined;

    Pool.prototype.request = async function(opts: RequestArgs): Promise<Dispatcher.ResponseData> {
        captured = opts;

        return {
            statusCode: 200,
            headers: {
                'content-type': 'text/plain'
            },
            body: Readable.from([Buffer.from('ok')]),
            trailers: {}
        } as unknown as Dispatcher.ResponseData;
    };

    return {
        captured: () => {
            assert.ok(captured);
            return captured;
        }
    };
}

async function serialize(body: unknown): Promise<{ type: string; lines: string[] }> {
    assert.ok(body instanceof FormData);
    const res = new Response(body);

    return {
        type: res.headers.get('content-type') || '',
        lines: (await res.text()).split('\r\n')
    };
}

test('Files.uploadPackage sends undici FormData for certificate auth', async () => {
    const mock = mockRequest();

    try {
        const api = new TAKAPI(new URL('https://tak.example.com'), new APIAuthCertificate('cert', 'key'));

        const res = await api.Files.uploadPackage({
            name: 'mission.zip',
            creatorUid: 'user-1',
            hash: 'hash-123',
            keywords: ['alpha'],
            groups: ['Blue']
        }, Buffer.from('zip-bytes'));

        const captured = mock.captured();

        assert.equal(res, 'ok');
        assert.equal(captured.path, '/Marti/sync/missionupload?filename=mission.zip&creatorUid=user-1&hash=hash-123&keyword=missionpackage&keyword=alpha&Groups=Blue');
        assert.equal(captured.method, 'POST');
        assert.equal((captured.headers as IncomingHttpHeaders)['Content-Type'], undefined);

        const { type, lines } = await serialize(captured.body);

        assert.match(type, /^multipart\/form-data; boundary=/);
        assert.equal(lines[1], 'Content-Disposition: form-data; name="assetfile"; filename="mission.zip"');
        assert.equal(lines[2], 'Content-Type: application/zip');
        assert.equal(lines[3], '');
        assert.equal(lines[4], 'zip-bytes');
    } finally {
        Pool.prototype.request = originalRequest;
    }
});

test('Files.uploadPackage encodes CR and LF in the multipart file name', async () => {
    const mock = mockRequest();

    try {
        const api = new TAKAPI(new URL('https://tak.example.com'), new APIAuthCertificate('cert', 'key'));

        await api.Files.uploadPackage({
            name: 'evil\r\nX-Injected: yes\r\n\r\n--x',
            creatorUid: 'user-1',
            hash: 'hash-123',
            mimetype: 'application/zip'
        }, Buffer.from('zip-bytes'));

        const { lines } = await serialize(mock.captured().body);

        assert.equal(lines[1], 'Content-Disposition: form-data; name="assetfile"; filename="evil%0D%0AX-Injected: yes%0D%0A%0D%0A--x"');
        assert.equal(lines[2], 'Content-Type: application/zip');
        assert.equal(lines[3], '');
        assert.equal(lines[4], 'zip-bytes');
        assert.equal(lines.some((line) => line.startsWith('X-Injected')), false);
    } finally {
        Pool.prototype.request = originalRequest;
    }
});

test('TAKAPI.fetch converts a built-in FormData for certificate auth', async () => {
    const mock = mockRequest();

    try {
        const api = new TAKAPI(new URL('https://tak.example.com'), new APIAuthCertificate('cert', 'key'));

        const form = new globalThis.FormData();
        form.append('field', 'value');
        form.append('assetfile', new Blob(['zip-bytes'], { type: 'application/zip' }), 'mission.zip');

        await api.fetch(new URL('https://tak.example.com/Marti/sync/missionupload'), {
            method: 'POST',
            body: form
        });

        const { lines } = await serialize(mock.captured().body);

        assert.equal(lines[1], 'Content-Disposition: form-data; name="field"');
        assert.equal(lines[3], 'value');
        assert.equal(lines[5], 'Content-Disposition: form-data; name="assetfile"; filename="mission.zip"');
        assert.equal(lines[6], 'Content-Type: application/zip');
        assert.equal(lines[8], 'zip-bytes');
    } finally {
        Pool.prototype.request = originalRequest;
    }
});

test('Files.uploadPackage sends multipart for token auth', async () => {
    const server = http.createServer((req, res) => {
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => { chunks.push(chunk); });
        req.on('end', () => {
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({
                type: req.headers['content-type'],
                body: Buffer.concat(chunks).toString()
            }));
        });
    }).listen(0, '127.0.0.1');

    await once(server, 'listening');

    try {
        const { port } = server.address() as AddressInfo;
        const api = new TAKAPI(new URL(`http://127.0.0.1:${port}`), new APIAuthToken('jwt'));

        const res = typed<{ type: string; body: string }>(await api.Files.uploadPackage({
            name: 'mission.zip',
            creatorUid: 'user-1',
            hash: 'hash-123'
        }, Buffer.from('zip-bytes')));

        const lines = res.body.split('\r\n');

        assert.match(res.type, /^multipart\/form-data; boundary=/);
        assert.equal(lines[1], 'Content-Disposition: form-data; name="assetfile"; filename="mission.zip"');
        assert.equal(lines[4], 'zip-bytes');
    } finally {
        server.close();
    }
});

function spoolDirs(): string[] {
    return fs.readdirSync(os.tmpdir()).filter((name) => name.startsWith('node-tak-'));
}

test('Files.uploadPackage spools a Readable to a private temp file and removes it', async () => {
    const before = spoolDirs();
    let seen: { dir: number; file: number; name: string; lines: string[] } | undefined;

    Pool.prototype.request = async function(opts: RequestArgs): Promise<Dispatcher.ResponseData> {
        const created = spoolDirs().filter((name) => !before.includes(name));
        assert.equal(created.length, 1);

        const dir = path.join(os.tmpdir(), created[0]);
        const files = fs.readdirSync(dir);
        assert.deepEqual(files, ['upload']);

        seen = {
            dir: fs.statSync(dir).mode & 0o777,
            file: fs.statSync(path.join(dir, files[0])).mode & 0o777,
            name: created[0],
            lines: (await serialize(opts.body)).lines
        };

        return {
            statusCode: 200,
            headers: { 'content-type': 'text/plain' },
            body: Readable.from([Buffer.from('ok')]),
            trailers: {}
        } as unknown as Dispatcher.ResponseData;
    };

    try {
        const api = new TAKAPI(new URL('https://tak.example.com'), new APIAuthCertificate('cert', 'key'));

        await api.Files.uploadPackage({
            name: '../../etc/mission.zip',
            creatorUid: 'user-1',
            hash: 'hash-123'
        }, Readable.from([Buffer.from('zip-'), Buffer.from('bytes')]));

        assert.ok(seen);
        assert.equal(seen.dir, 0o700);
        assert.equal(seen.file, 0o600);
        assert.match(seen.name, /^node-tak-[A-Za-z0-9]{6}$/);
        assert.equal(seen.lines[1], 'Content-Disposition: form-data; name="assetfile"; filename="../../etc/mission.zip"');
        assert.equal(seen.lines[2], 'Content-Type: application/zip');
        assert.equal(seen.lines[4], 'zip-bytes');
        assert.deepEqual(spoolDirs(), before);
    } finally {
        Pool.prototype.request = originalRequest;
    }
});

test('Files.uploadPackage removes the temp file when the upload or the stream fails', async () => {
    const before = spoolDirs();

    Pool.prototype.request = async function(): Promise<Dispatcher.ResponseData> {
        throw new Error('connection reset');
    };

    try {
        const api = new TAKAPI(new URL('https://tak.example.com'), new APIAuthCertificate('cert', 'key'));
        const opts = { name: 'mission.zip', creatorUid: 'user-1', hash: 'hash-123' };

        await assert.rejects(api.Files.uploadPackage(opts, Readable.from([Buffer.from('zip-bytes')])));
        assert.deepEqual(spoolDirs(), before);

        await assert.rejects(api.Files.uploadPackage(opts, Readable.from((function*() {
            yield Buffer.from('zip-');
            throw new Error('source failed');
        })())), /source failed/);
        assert.deepEqual(spoolDirs(), before);
    } finally {
        Pool.prototype.request = originalRequest;
    }
});

test('Files.uploadPackage sends a Blob without a temp file', async () => {
    const before = spoolDirs();
    let lines: string[] = [];

    Pool.prototype.request = async function(opts: RequestArgs): Promise<Dispatcher.ResponseData> {
        assert.deepEqual(spoolDirs(), before);
        lines = (await serialize(opts.body)).lines;

        return {
            statusCode: 200,
            headers: { 'content-type': 'text/plain' },
            body: Readable.from([Buffer.from('ok')]),
            trailers: {}
        } as unknown as Dispatcher.ResponseData;
    };

    try {
        const api = new TAKAPI(new URL('https://tak.example.com'), new APIAuthCertificate('cert', 'key'));

        await api.Files.uploadPackage({
            name: 'mission.zip',
            creatorUid: 'user-1',
            hash: 'hash-123'
        }, new Blob(['zip-bytes']));

        assert.equal(lines[2], 'Content-Type: application/zip');
        assert.equal(lines[4], 'zip-bytes');
    } finally {
        Pool.prototype.request = originalRequest;
    }
});

test('Files.upload falls back to application/octet-stream when name has no extension', async () => {
    let captured: RequestArgs | undefined;

    Pool.prototype.request = async function(opts: RequestArgs): Promise<Dispatcher.ResponseData> {
        captured = opts;

        return {
            statusCode: 200,
            headers: {
                'content-type': 'application/json'
            },
            body: Readable.from([Buffer.from(JSON.stringify({
                UID: 'uid-1',
                SubmissionDateTime: '2026-01-01T00:00:00.000Z',
                Keywords: [],
                MIMEType: 'application/octet-stream',
                SubmissionUser: 'user-1',
                PrimaryKey: 'pk-1',
                Hash: 'hash-1',
                CreatorUid: 'user-1',
                Name: 'hash-without-extension'
            }))]),
            trailers: {}
        } as unknown as Dispatcher.ResponseData;
    };

    try {
        const api = new TAKAPI(new URL('https://tak.example.com'), new APIAuthCertificate('cert', 'key'));

        const res = await api.Files.upload({
            name: 'hash-without-extension',
            contentLength: 9,
            keywords: [],
            creatorUid: 'user-1'
        }, Buffer.from('zip-bytes'));

        assert.equal(res.Hash, 'hash-1');
        assert.ok(captured);
        assert.equal(captured.path, '/Marti/sync/upload?name=hash-without-extension&keywords=&creatorUid=user-1');

        const headers = captured.headers as IncomingHttpHeaders;
        assert.equal(headers['Content-Type'], 'application/octet-stream');
        assert.equal(headers['Content-Length'], 9);

        assert.ok(captured.body instanceof Readable);
        assert.equal(await text(captured.body), 'zip-bytes');
    } finally {
        Pool.prototype.request = originalRequest;
    }
});

test('Files.upload passes uid metadata for map item attachments', async () => {
    let captured: RequestArgs | undefined;

    Pool.prototype.request = async function(opts: RequestArgs): Promise<Dispatcher.ResponseData> {
        captured = opts;

        return {
            statusCode: 200,
            headers: {
                'content-type': 'text/plain'
            },
            body: Readable.from([Buffer.from(JSON.stringify({
                UID: 'marker-1',
                SubmissionDateTime: '2026-01-01T00:00:00.000Z',
                Keywords: [],
                MIMEType: 'image/jpeg',
                SubmissionUser: 'user-1',
                PrimaryKey: '2',
                Hash: 'hash-2',
                CreatorUid: 'user-1',
                Name: 'photo.jpg'
            }))]),
            trailers: {}
        } as unknown as Dispatcher.ResponseData;
    };

    try {
        const api = new TAKAPI(new URL('https://tak.example.com'), new APIAuthCertificate('cert', 'key'));

        const res = await api.Files.upload({
            name: 'photo.jpg',
            contentLength: 9,
            keywords: [],
            creatorUid: 'user-1',
            uid: 'marker-1'
        }, Buffer.from('jpg-bytes'));

        assert.equal(res.UID, 'marker-1');
        assert.ok(captured);
        assert.equal(captured.path, '/Marti/sync/upload?name=photo.jpg&keywords=&creatorUid=user-1&uid=marker-1');
    } finally {
        Pool.prototype.request = originalRequest;
    }
});

test('APIAuthPassword surfaces transport causes during login', async () => {
    const api = new TAKAPI(new URL('https://tak.example.com'), new APIAuthPassword('alice', 'secret'));
    // oxlint-disable-next-line typescript/unbound-method
    const originalFetch = api.auth.fetch;

    api.auth.fetch = async () => {
        const cause: ErrorWithCode = new Error('certificate has expired');
        cause.code = 'CERT_HAS_EXPIRED';

        throw new TypeError('fetch failed', { cause });
    };

    await assert.rejects(
        api.auth.init(api),
        (err: unknown) => {
            assert.ok(err instanceof Error);
            assert.equal(err.name, 'PublicError');
            assert.match(err.message, /CERT_HAS_EXPIRED/);
            assert.match(err.message, /certificate has expired/);

            return true;
        }
    );

    api.auth.fetch = async () => {
        const cause: ErrorWithCode = new Error('connect ECONNREFUSED 127.0.0.1:8443');
        cause.code = 'ECONNREFUSED';

        throw new TypeError('fetch failed', { cause });
    };

    await assert.rejects(
        api.auth.init(api),
        (err: unknown) => {
            assert.ok(err instanceof Error);
            assert.equal(err.name, 'PublicError');
            assert.match(err.message, /ECONNREFUSED/);
            assert.match(err.message, /connect ECONNREFUSED 127\.0\.0\.1:8443/);

            return true;
        }
    );

    api.auth.fetch = originalFetch;
});