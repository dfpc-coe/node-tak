import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { Client } from 'undici';
import type { Dispatcher } from 'undici';
import TAKAPI from '../lib/api.js';
import { APIAuthCertificate } from '../lib/auth.js';

type RequestArgs = Parameters<Client['request']>[0];

// oxlint-disable-next-line typescript/unbound-method
const originalRequest = Client.prototype.request;

async function capture(
    response: string,
    fn: (api: TAKAPI) => Promise<unknown>
): Promise<{ requests: RequestArgs[], result: unknown }> {
    const requests: RequestArgs[] = [];

    Client.prototype.request = async function(opts: RequestArgs): Promise<Dispatcher.ResponseData> {
        requests.push(opts);

        return {
            statusCode: 200,
            headers: { 'content-type': 'application/json' },
            body: Readable.from([Buffer.from(response)]),
            trailers: {}
        } as unknown as Dispatcher.ResponseData;
    };

    try {
        const api = new TAKAPI(new URL('https://tak.example.com'), new APIAuthCertificate('cert', 'key'));
        const result = await fn(api);
        return { requests, result };
    } finally {
        Client.prototype.request = originalRequest;
    }
}

const FILE = {
    Name: 'photo.jpg',
    Hash: 'abc123',
    Size: '12kB',
    Time: '2026-11-24 20:59:44.0',
    User: 'admin',
    Creator: 'Admin',
    MimeType: 'image/jpeg',
    Keywords: 'one,two',
    Groups: 'Blue',
    Expiration: 'none',
};

const LIST = JSON.stringify({ version: '3', type: 'Files', data: [FILE] });

test('Files.metadata lists every File without filters', async () => {
    const { requests, result } = await capture(LIST, (api) => api.Files.metadata());

    assert.equal(requests.length, 1);
    assert.equal(requests[0].method, 'GET');
    assert.equal(requests[0].path, '/Marti/api/files/metadata');
    assert.deepEqual((result as { data: unknown }).data, [FILE]);
});

test('Files.metadata filters by Mission name', async () => {
    const { requests } = await capture(LIST, (api) => api.Files.metadata({
        mission: 'Test Mission',
        name: 'photo',
        sort: 'updateTime',
        ascending: false,
        page: 0,
        limit: 25,
    }));

    assert.equal(requests[0].path, '/Marti/api/files/metadata?mission=Test+Mission&name=photo&sort=updateTime&ascending=false&page=0&limit=25');
});

test('Files.metadata lists Files attached to any Mission', async () => {
    const { requests } = await capture(LIST, (api) => api.Files.metadata({ missionFiles: true, mission: undefined }));

    assert.equal(requests[0].path, '/Marti/api/files/metadata?missionFiles=true');
});

test('Files.count filters by Mission name', async () => {
    const { requests } = await capture(JSON.stringify({ version: '3', type: 'Count', data: 2 }), (api) => api.Files.count({ mission: 'Test Mission' }));

    assert.equal(requests[0].path, '/Marti/api/files/metadata/count?mission=Test+Mission');
});

test('Files.list searches every File without filters', async () => {
    const { requests } = await capture(JSON.stringify({ version: '3', type: 'Resource', data: [] }), (api) => api.Files.list());

    assert.equal(requests.length, 1);
    assert.equal(requests[0].path, '/Marti/api/sync/search');
});

test('Files.list filters Data Packages attached to a Mission', async () => {
    const { requests } = await capture(JSON.stringify({ version: '3', type: 'Resource', data: [] }), (api) => api.Files.list({
        mission: 'Fire Ops',
        keyword: ['missionpackage', 'fire']
    }));

    const url = new URL(requests[0].path, 'https://tak.example.com');
    assert.equal(url.pathname, '/Marti/api/sync/search');
    assert.equal(url.searchParams.get('mission'), 'Fire Ops');
    assert.deepEqual(url.searchParams.getAll('keyword'), ['missionpackage', 'fire']);
});
