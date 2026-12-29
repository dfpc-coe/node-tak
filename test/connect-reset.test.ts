import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import type { AddressInfo } from 'node:net';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import TAK from '../index.js';

test('TAK - peer closing before TLS handshake completes does not throw', async () => {
    const server = net.createServer((socket) => {
        socket.end();
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');

    try {
        const { port } = server.address() as AddressInfo;
        const tak = new TAK(
            new URL(`ssl://127.0.0.1:${port}`),
            { cert: '', key: '' },
            { id: 'connect-reset' },
        );
        await tak.connect_ssl();

        const events: string[] = [];
        for (const name of ['error', 'end', 'close']) {
            tak.on(name, () => {
                events.push(name);
            });
        }

        await once(tak, 'end');
        await sleep(50);

        assert.deepEqual(events, ['end']);
        assert.equal(tak.destroyed, true);
        assert.equal(tak.client, undefined);
    } finally {
        server.close();
    }
});
