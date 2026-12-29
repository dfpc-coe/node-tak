import test from 'node:test';
import assert from 'node:assert/strict';
import tls from 'node:tls';
import type { AddressInfo } from 'node:net';
import { once } from 'node:events';
import forge from 'node-forge';
import type CoT from '@tak-ps/node-cot';
import TAK from '../index.js';

function selfSigned(): { cert: string; key: string } {
    const keys = forge.pki.rsa.generateKeyPair(2048);
    const cert = forge.pki.createCertificate();
    const attrs = [{ name: 'commonName', value: 'localhost' }];

    cert.publicKey = keys.publicKey;
    cert.serialNumber = '01';
    cert.validity.notBefore = new Date(Date.now() - 60_000);
    cert.validity.notAfter = new Date(Date.now() + 3_600_000);
    cert.setSubject(attrs);
    cert.setIssuer(attrs);
    cert.sign(keys.privateKey, forge.md.sha256.create());

    return {
        cert: forge.pki.certificateToPem(cert),
        key: forge.pki.privateKeyToPem(keys.privateKey)
    };
}

test('TAK - a character split across two socket chunks is decoded intact', async () => {
    const auth = selfSigned();
    const callsign = 'Zoë 火';
    const event = Buffer.from(
        '<event version="2.0" uid="split-1" type="a-f-G" how="m-g" time="2026-01-01T00:00:00Z" start="2026-01-01T00:00:00Z" stale="2026-01-01T00:10:00Z">'
        + '<point lat="0" lon="0" hae="0" ce="0" le="0"/>'
        + `<detail><contact callsign="${callsign}"/></detail>`
        + '</event>'
    );
    const split = event.indexOf(Buffer.from('ë')) + 1;

    const server = tls.createServer({ ...auth, requestCert: false }, (socket) => {
        socket.on('error', () => {});
        socket.setNoDelay(true);
        socket.write(event.subarray(0, split));

        setTimeout(() => {
            socket.write(event.subarray(split));
        }, 50);
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');

    const { port } = server.address() as AddressInfo;
    const tak = new TAK(new URL(`ssl://127.0.0.1:${port}`), auth, { id: 'socket-utf8' });
    tak.on('error', () => {});

    try {
        const received = once(tak, 'cot');
        await tak.connect_ssl();

        const [cot] = await received as [CoT];
        assert.equal(cot.raw.event.detail?.contact?._attributes.callsign, callsign);
    } finally {
        tak.destroy();
        server.close();
    }
});
