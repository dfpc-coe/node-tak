import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import TAKAPI from '../lib/api.js';
import { APIAuthCertificate } from '../lib/auth.js';
import type { APIAuthCertificateOptions } from '../lib/auth.js';

// Self-signed test certificates: CN=localhost, expire 2036-12
const SERVER_KEY = `-----BEGIN PRIVATE KEY-----
MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQgGnwmp5flbYAD06b8
c5j4/HH4rb3Ex8Loc6UPlVYv5D2hRANCAAT5fGoAWTkwgqzJhqz2txxfhxVMLqO2
gUjdaZUjYm34fnF8ak+jq56yYr7z96tyHVo85IgFI6eKdLSB8hj44Uj4
-----END PRIVATE KEY-----`;
const SERVER_CERT = `-----BEGIN CERTIFICATE-----
MIIBeTCCAR6gAwIBAgIUYIPc8UezzjjDJ/9+UAtL6M7YFOIwCgYIKoZIzj0EAwIw
FDESMBAGA1UEAwwJbG9jYWxob3N0MB4XDTI2MTIyNDE4NTUzN1oXDTM2MTIyMTE4
NTUzN1owFDESMBAGA1UEAwwJbG9jYWxob3N0MFkwEwYHKoZIzj0CAQYIKoZIzj0D
AQcDQgAE+XxqAFk5MIKsyYas9rccX4cVTC6jtoFI3WmVI2Jt+H5xfGpPo6uesmK+
8/erch1aPOSIBSOninS0gfIY+OFI+KNOMEwwHQYDVR0OBBYEFPOePQWfpOqMPb6Y
ujVkN+ikCcXsMA8GA1UdEwEB/wQFMAMBAf8wGgYDVR0RBBMwEYIJbG9jYWxob3N0
hwR/AAABMAoGCCqGSM49BAMCA0kAMEYCIQDFiS/IAEQJtluuuSkh/BOxMd6IGNOg
kDpwn57Dl4AFdQIhALpFjGF8wk266acP+egxY+MP3/Q9G0ukzHKz1BEya8Sh
-----END CERTIFICATE-----`;
const OTHER_CERT = `-----BEGIN CERTIFICATE-----
MIIBeTCCAR6gAwIBAgIUSkrsUDYaYrPMFpUZH91Zj2SLBkYwCgYIKoZIzj0EAwIw
FDESMBAGA1UEAwwJbG9jYWxob3N0MB4XDTI2MTIyNDE4NTUzN1oXDTM2MTIyMTE4
NTUzN1owFDESMBAGA1UEAwwJbG9jYWxob3N0MFkwEwYHKoZIzj0CAQYIKoZIzj0D
AQcDQgAEM/4Apn2ywocSlVOk9RLHmbc7adRxFDl+ARreKQstJkBm4vaSGsHDYiCh
HEJn/fATRLiVbbdYbCkAR1IxA2TybaNOMEwwHQYDVR0OBBYEFJf1Lfq6LRe4BThS
I6GndqQEUjBmMA8GA1UdEwEB/wQFMAMBAf8wGgYDVR0RBBMwEYIJbG9jYWxob3N0
hwR/AAABMAoGCCqGSM49BAMCA0kAMEYCIQCWSWWq+NxNCsCvkeH77/hPn44E26py
t25Kb6DLrLY6hAIhALTwtnKVr6hCDPHByIvk9KnhzjFZNF2FpPSIkeuGMYCv
-----END CERTIFICATE-----`;

async function request(opts?: APIAuthCertificateOptions): Promise<unknown> {
    const server = https.createServer({ key: SERVER_KEY, cert: SERVER_CERT }, (_, res) => {
        res.end(JSON.stringify({ ok: true }));
    });

    await new Promise<void>((resolve) => { server.listen(0, 'localhost', resolve); });

    try {
        const { port } = server.address() as AddressInfo;
        const url = new URL(`https://localhost:${port}`);
        const auth = new APIAuthCertificate(SERVER_CERT, SERVER_KEY, opts);
        const api = new TAKAPI(url, auth);
        const res = await auth.fetch(api, new URL('/Marti/api/version', url), {}) as { json: () => Promise<unknown> };
        return await res.json();
    } finally {
        server.closeAllConnections();
        await new Promise((resolve) => { server.close(resolve); });
    }
}

test('APIAuthCertificate - server certificate is not verified by default', async () => {
    assert.deepEqual(await request(), { ok: true });
});

test('APIAuthCertificate - ca alone does not enable verification', async () => {
    assert.deepEqual(await request({ ca: OTHER_CERT }), { ok: true });
});

test('APIAuthCertificate - rejectUnauthorized: false is honoured', async () => {
    assert.deepEqual(await request({ rejectUnauthorized: false }), { ok: true });
});

test('APIAuthCertificate - rejectUnauthorized refuses an untrusted server', async () => {
    await assert.rejects(request({ rejectUnauthorized: true }), /self-signed certificate/);
});

test('APIAuthCertificate - rejectUnauthorized refuses a server not signed by ca', async () => {
    await assert.rejects(request({ rejectUnauthorized: true, ca: OTHER_CERT }), /self-signed certificate/);
});

test('APIAuthCertificate - rejectUnauthorized accepts a server signed by ca', async () => {
    assert.deepEqual(await request({ rejectUnauthorized: true, ca: SERVER_CERT }), { ok: true });
});

test('APIAuthCertificate - connections are reused between requests & instances', async () => {
    let connections = 0;

    const server = https.createServer({ key: SERVER_KEY, cert: SERVER_CERT }, (_, res) => {
        res.end(JSON.stringify({ ok: true }));
    });
    server.on('secureConnection', () => { connections++; });

    await new Promise<void>((resolve) => { server.listen(0, 'localhost', resolve); });

    try {
        const { port } = server.address() as AddressInfo;
        const url = new URL(`https://localhost:${port}`);

        for (let i = 0; i < 25; i++) {
            const api = new TAKAPI(url, new APIAuthCertificate(SERVER_CERT, SERVER_KEY));
            assert.deepEqual(await api.fetch(new URL('/Marti/api/version', url)), '{"ok":true}');
        }

        assert.ok(connections <= 2, `${connections} connections opened for 25 requests`);
        const shared = connections;

        const other = new TAKAPI(url, new APIAuthCertificate(OTHER_CERT, SERVER_KEY));
        await assert.rejects(other.fetch(new URL('/Marti/api/version', url)));

        const verified = new TAKAPI(url, new APIAuthCertificate(SERVER_CERT, SERVER_KEY, { ca: SERVER_CERT, rejectUnauthorized: true }));
        assert.deepEqual(await verified.fetch(new URL('/Marti/api/version', url)), '{"ok":true}');

        assert.equal(connections, shared + 1);
    } finally {
        APIAuthCertificate.closeAll();
        server.closeAllConnections();
        await new Promise((resolve) => { server.close(resolve); });
    }
});
