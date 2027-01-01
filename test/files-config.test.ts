import test from 'node:test';
import assert from 'node:assert/strict';
import Err from '@openaddresses/batch-error';
import TAKAPI from '../lib/api.js';
import Files from '../lib/api/files.js';

/** `Files` against a TAK Server answering each path as `answer` says, noting what was asked */
function files(answer: (path: string) => unknown) {
    const asked: string[] = [];
    const api = {
        url: new URL('https://tak.example.com:8443'),
        fetch: async (url: URL) => {
            asked.push(url.pathname);
            return answer(url.pathname);
        }
    } as unknown as TAKAPI;

    return { client: new Files(api), asked };
}

const fail = (status: number) => {
    throw new Err(status, null, `Status Code: ${status}`);
};

test('Files.config asks where TAK Server 5.9-RELEASE-39 serves it', async () => {
    const { client, asked } = files(() => ({ uploadSizeLimit: 400 }));

    assert.deepEqual(await client.config(), { uploadSizeLimit: 400 });
    assert.deepEqual(asked, ['/Marti/api/files/config']);
});

test('Files.config falls back to the older path on a 404', async () => {
    const { client, asked } = files((path) => path.startsWith('/Marti') ? fail(404) : { uploadSizeLimit: 400 });

    assert.deepEqual(await client.config(), { uploadSizeLimit: 400 });
    assert.deepEqual(asked, ['/Marti/api/files/config', '/files/api/config']);
});

test('Files.config falls back to the older path on the 400 of TAK Server 5.8-RELEASE105', async () => {
    const { client, asked } = files((path) => path.startsWith('/Marti') ? fail(400) : { uploadSizeLimit: 400 });

    assert.deepEqual(await client.config(), { uploadSizeLimit: 400 });
    assert.deepEqual(asked, ['/Marti/api/files/config', '/files/api/config']);
});

test('Files.config reports the first error when neither path answers', async () => {
    const { client, asked } = files((path) => path.startsWith('/Marti') ? fail(401) : fail(403));

    await assert.rejects(client.config(), { status: 401 });
    assert.deepEqual(asked, ['/Marti/api/files/config', '/files/api/config']);
});

test('Files.config reports the error of the older path after a 404', async () => {
    const { client, asked } = files((path) => path.startsWith('/Marti') ? fail(404) : fail(500));

    await assert.rejects(client.config(), { status: 500 });
    assert.deepEqual(asked, ['/Marti/api/files/config', '/files/api/config']);
});

test('Files.config does not fall back on an error that is not an HTTP answer', async () => {
    const { client, asked } = files(() => { throw new TypeError('fetch failed'); });

    await assert.rejects(client.config(), TypeError);
    assert.deepEqual(asked, ['/Marti/api/files/config']);
});
