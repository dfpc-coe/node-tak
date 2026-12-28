import test from 'node:test';
import assert from 'node:assert/strict';
import TAKAPI from '../lib/api.js';
import Files from '../lib/api/files.js';

/** `Files` against a TAK Server answering each path as `answer` says, noting what was asked */
function files(answer: (path: string) => unknown) {
    const asked: string[] = [];
    const api = {
        url: new URL('https://tak.example.com:8443'),
        fetch: async (url: URL, opts: { method: string }) => {
            asked.push(`${opts.method} ${url.pathname}${url.search}`);
            return answer(url.pathname);
        }
    } as unknown as TAKAPI;

    return { client: new Files(api), asked };
}

test('Files.delete uses the address TAK Server allows DELETE on', async () => {
    const { client, asked } = files(() => ({}));

    await client.delete('abc123');

    assert.deepEqual(asked, ['DELETE /Marti/api/files/abc123']);
});
