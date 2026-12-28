import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import forge from 'node-forge';
import { getPemFromP12 } from '@tak-ps/node-p12';
import TAKAPI from '../lib/api.js';
import { APIAuthCertificate, APIAuthPassword } from '../lib/auth.js';

const skip = process.platform === 'win32';

function body(value: string): string {
    return value.replaceAll(/-----[^-]+-----/g, '').replaceAll(/\s/g, '');
}

async function fixture(): Promise<{ api: TAKAPI; cert: string; key: string; dir: string }> {
    const pair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const clientKey = pair.privateKey.export({ type: 'pkcs8', format: 'pem' });

    const x509 = forge.pki.createCertificate();
    x509.publicKey = forge.pki.publicKeyFromPem(pair.publicKey.export({ type: 'spki', format: 'pem' }));
    x509.serialNumber = '01';
    x509.validity.notBefore = new Date(Date.now() - 60_000);
    x509.validity.notAfter = new Date(Date.now() + 86_400_000);
    x509.setSubject([{ name: 'commonName', value: 'alice@example.com' }]);
    x509.setIssuer([{ name: 'commonName', value: 'alice@example.com' }]);
    x509.sign(forge.pki.privateKeyFromPem(pair.privateKey.export({ type: 'pkcs1', format: 'pem' })), forge.md.sha256.create());

    const certificate = forge.pki.certificateToPem(x509);

    return {
        api: new TAKAPI(new URL('https://tak.example.com:8443'), new APIAuthCertificate(certificate, clientKey, { ca: certificate })),
        cert: certificate,
        key: clientKey,
        dir: await fs.mkdtemp(path.join(os.tmpdir(), 'node-tak-'))
    };
}

test('Credentials.export - p12 round trips to the same certificate & key', async () => {
    const { api, cert, dir } = await fixture();

    try {
        const res = await api.Credentials.export({ type: 'p12', dir, password: 'atakatak' });

        const file = path.join(dir, 'alice@example.com.p12');
        assert.deepEqual(res, { type: 'p12', files: [file] });
        if (!skip) assert.equal((await fs.stat(file)).mode & 0o777, 0o600);

        const parsed = getPemFromP12(file, 'atakatak');
        assert.equal(parsed.commonName, 'alice@example.com');
        assert.equal(body(parsed.pemCertificate), body(cert));

        assert.throws(() => getPemFromP12(file, 'wrong'));
    } finally {
        await fs.rm(dir, { recursive: true });
    }
});

test('Credentials.p12 - holds the key, certificate & ca', async () => {
    const { api, cert, key, dir } = await fixture();

    try {
        const p12 = await api.Credentials.p12({ password: 'atakatak' });

        const read = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.createBuffer(p12.toString('binary'))), 'atakatak');

        const keys = read.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? [];
        assert.equal(keys.length, 1);
        assert.ok(keys[0].key);
        assert.equal(body(forge.pki.privateKeyToPem(keys[0].key)), body(crypto.createPrivateKey(key).export({ type: 'pkcs1', format: 'pem' })));

        const certs = read.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? [];
        assert.equal(certs.length, 2);
        for (const bag of certs) {
            assert.ok(bag.cert);
            assert.equal(body(forge.pki.certificateToPem(bag.cert)), body(cert));
        }

        assert.ok(p12.includes(Buffer.from('060960864801650304012a', 'hex')), 'key is encrypted with AES-256-CBC');
        assert.ok(p12.includes(Buffer.from('06082a864886f70d0209', 'hex')), 'key is derived with PBKDF2 HMAC-SHA256');
    } finally {
        await fs.rm(dir, { recursive: true });
    }
});

test('Credentials.p12 - a key that does not match the certificate is refused', async () => {
    const a = await fixture();
    const b = await fixture();

    try {
        await assert.rejects(a.api.Credentials.p12({ password: 'atakatak', auth: { cert: a.cert, key: b.key } }), /does not match the certificate/);
    } finally {
        await fs.rm(a.dir, { recursive: true });
        await fs.rm(b.dir, { recursive: true });
    }
});

test('Credentials.export - p12 requires a password', async () => {
    const { api, dir } = await fixture();

    try {
        await assert.rejects(api.Credentials.export({ type: 'p12', dir }), /password is required/);
        assert.deepEqual(await fs.readdir(dir), []);
    } finally {
        await fs.rm(dir, { recursive: true });
    }
});

test('Credentials.export - pem writes certificate, key & ca', async () => {
    const { api, cert, key, dir } = await fixture();

    try {
        const res = await api.Credentials.export({ type: 'pem', dir, name: 'alice' });

        assert.deepEqual(res.files, [
            path.join(dir, 'alice.pem'),
            path.join(dir, 'alice.key'),
            path.join(dir, 'alice-ca.pem')
        ]);

        assert.equal(String(await fs.readFile(res.files[0])), cert.trim() + '\n');
        assert.equal(String(await fs.readFile(res.files[1])), key.trim() + '\n');
        assert.equal(String(await fs.readFile(res.files[2])), cert.trim() + '\n');

        if (!skip) {
            for (const file of res.files) {
                assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
            }
        }
    } finally {
        await fs.rm(dir, { recursive: true });
    }
});

test('Credentials.export - existing files are kept unless overwrite is set', async () => {
    const { api, key, dir } = await fixture();

    try {
        await fs.writeFile(path.join(dir, 'alice.key'), 'old');

        await assert.rejects(api.Credentials.export({ type: 'pem', dir, name: 'alice' }), /alice\.key already exists/);
        assert.equal(String(await fs.readFile(path.join(dir, 'alice.key'))), 'old');

        await api.Credentials.export({ type: 'pem', dir, name: 'alice', overwrite: true });
        assert.equal(String(await fs.readFile(path.join(dir, 'alice.key'))), key.trim() + '\n');
    } finally {
        await fs.rm(dir, { recursive: true });
    }
});

test('Credentials.export - name cannot leave the output directory', async () => {
    const { api, dir } = await fixture();

    try {
        await assert.rejects(api.Credentials.export({ type: 'pem', dir, name: '../alice' }), /file name, not a path/);
        await assert.rejects(api.Credentials.export({ type: 'pem', dir, name: '..' }), /file name, not a path/);
    } finally {
        await fs.rm(dir, { recursive: true });
    }
});

test('Credentials.export - explicit credentials are used without Certificate Auth', async () => {
    const { cert, key, dir } = await fixture();
    const api = new TAKAPI(new URL('https://tak.example.com:8443'), new APIAuthPassword('alice', 'secret'));

    try {
        await assert.rejects(api.Credentials.export({ type: 'pem', dir }), /Must use Certificate Auth/);

        const res = await api.Credentials.export({ type: 'pem', dir, auth: { cert, key } });
        assert.deepEqual(res.files, [
            path.join(dir, 'alice@example.com.pem'),
            path.join(dir, 'alice@example.com.key')
        ]);
    } finally {
        await fs.rm(dir, { recursive: true });
    }
});

test('Credentials.export - a missing output directory is created owner only', async () => {
    const { api, dir } = await fixture();
    const umask = process.umask(0o022);

    try {
        const out = path.join(dir, 'a', 'b');
        const res = await api.Credentials.export({ type: 'pem', dir: out, name: 'alice' });

        assert.equal(res.files[0], path.join(out, 'alice.pem'));
        if (!skip) {
            assert.equal((await fs.stat(out)).mode & 0o777, 0o700);
            assert.equal((await fs.stat(path.join(dir, 'a'))).mode & 0o777, 0o700);
        }
    } finally {
        process.umask(umask);
        await fs.rm(dir, { recursive: true });
    }
});
