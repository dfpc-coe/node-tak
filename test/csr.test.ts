import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import forge from 'node-forge';
import { createCSR } from '../lib/utils/csr.js';

function inspect(csr: string): { verified: boolean; subject: string; modulus: string; bits: number; signature: string } {
    const req = forge.pki.certificationRequestFromPem(csr);
    const publicKey: forge.pki.rsa.PublicKey = req.publicKey as forge.pki.rsa.PublicKey;

    const subject: string[] = [];
    for (const attr of req.subject.attributes) {
        subject.unshift(`${String(attr.shortName)}=${forge.util.decodeUtf8(String(attr.value))}`);
    }

    return {
        verified: req.verify(),
        subject: subject.join(','),
        modulus: publicKey.n.toString(16).toUpperCase(),
        bits: publicKey.n.bitLength(),
        signature: forge.pki.oids[String(req.signatureOid)] ?? ''
    };
}

test('createCSR - the request verifies & carries the subject', async () => {
    const { csr, key } = await createCSR({
        commonName: 'alice@example.com',
        organization: 'CO-TAK',
        organizationUnit: 'WILDFIRE'
    });

    const req = inspect(csr);
    assert.equal(req.verified, true);
    assert.equal(req.subject, 'CN=alice@example.com,OU=WILDFIRE,O=CO-TAK');
    assert.equal(req.bits, 2048);
    assert.equal(req.signature, 'sha256WithRSAEncryption');

    assert.match(key, /^-----BEGIN PRIVATE KEY-----\n/);
    const jwk = crypto.createPrivateKey(key).export({ format: 'jwk' });
    assert.equal(Buffer.from(String(jwk.n), 'base64url').toString('hex').toUpperCase(), req.modulus);
});

test('createCSR - common name only, long & non ASCII values', async () => {
    const commonName = 'Zoë ' + 'x'.repeat(200);
    const { csr } = await createCSR({ commonName });

    const req = inspect(csr);
    assert.equal(req.verified, true);
    assert.equal(req.subject, `CN=${commonName}`);
});

test('createCSR - a common name is required', async () => {
    await assert.rejects(createCSR({ commonName: '' }), /Common Name is required/);
});
