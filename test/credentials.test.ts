import test from 'node:test';
import assert from 'node:assert/strict';
import TAKAPI from '../lib/api.js';
import Credentials from '../lib/api/credentials.js';
import { APIAuthPassword } from '../lib/auth.js';

const CONFIG = `<ns2:certificateConfig xmlns:ns2="com.bbn.marti.config"><nameEntries>
    <nameEntry name="O" value="TAK"/><nameEntry name="OU" value="TAK Unit"/>
</nameEntries></ns2:certificateConfig>`;

/** `generate()` against a TAK Server which signs with a chain of `ca` */
async function generate(ca: Record<string, string>) {
    const api = {
        url: new URL('https://tak.example.com:8446'),
        auth: new APIAuthPassword('alice', 'secret'),
        fetch: async (url: URL) => url.pathname.endsWith('/tls/config') ? CONFIG : { signedCert: 'leaf\n', ...ca }
    } as unknown as TAKAPI;

    return new Credentials(api).generate();
}

test('Credentials.generate keeps every CA of the signing chain, in order', async () => {
    const res = await generate({ ca2: 'Root', ca0: 'Enrollment', ca1: 'Intermediate' });

    assert.deepEqual(res.ca, ['Enrollment', 'Intermediate', 'Root']);
});

test('Credentials.generate returns the CAs there are for a shorter chain', async () => {
    assert.deepEqual((await generate({ ca0: 'Signing', ca1: 'Root' })).ca, ['Signing', 'Root']);
    assert.deepEqual((await generate({})).ca, []);
});
