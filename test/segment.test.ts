import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { Pool } from 'undici';
import type { Dispatcher } from 'undici';
import TAKAPI from '../lib/api.js';
import { APIAuthCertificate } from '../lib/auth.js';
import { segment } from '../lib/utils/segment.js';

type RequestArgs = Parameters<Pool['request']>[0];

// oxlint-disable-next-line typescript/unbound-method
const originalRequest = Pool.prototype.request;

const TRAVERSAL = '../../victim-mission/role?clientUid=EVIL&x=';
const ENCODED = encodeURIComponent(TRAVERSAL);

test('segment encodes a value as one path segment', () => {
    assert.equal(segment('abc-123'), 'abc-123');
    assert.equal(segment(12), '12');
    assert.equal(segment('../a?b=c#d'), '..%2Fa%3Fb%3Dc%23d');
});

test('segment refuses empty and dot segments', () => {
    for (const value of ['', '.', '..']) {
        assert.throws(() => segment(value), /Invalid path segment/);
    }
});

test('IDs stay inside their own endpoint', async () => {
    const requests: RequestArgs[] = [];

    Pool.prototype.request = async function(opts: RequestArgs): Promise<Dispatcher.ResponseData> {
        requests.push(opts);

        return {
            statusCode: 200,
            headers: { 'content-type': 'application/json' },
            body: Readable.from([Buffer.from(JSON.stringify({ version: '3', type: 'Mission', data: {}, feeds: [] }))]),
            trailers: {}
        } as unknown as Dispatcher.ResponseData;
    };

    try {
        const api = new TAKAPI(new URL('https://tak.example.com:8443'), new APIAuthCertificate('cert', 'key'));

        await api.MissionLog.delete(TRAVERSAL);
        await api.MissionLayer.rename('mission', TRAVERSAL, { name: 'name', creatorUid: 'uid' });
        await api.Repeater.delete(TRAVERSAL);
        await api.Files.adminDelete(TRAVERSAL);
        await api.Video.update({ uuid: TRAVERSAL, active: true, alias: 'alias', feeds: [] });

        assert.deepEqual(requests.map((req) => req.path.split('?')[0]), [
            `/Marti/api/missions/logs/entries/${ENCODED}`,
            `/Marti/api/missions/mission/layers/${ENCODED}/name`,
            `/Marti/api/repeater/remove/${ENCODED}`,
            `/Marti/api/files/${ENCODED}`,
            `/Marti/api/video/${ENCODED}`,
            `/Marti/api/video/${ENCODED}`,
        ]);

        await assert.rejects(api.MissionLog.delete('..'), /Invalid path segment/);
        await assert.rejects(api.MissionLayer.rename('mission', '..', { name: 'name', creatorUid: 'uid' }), /Invalid path segment/);
        assert.equal(requests.length, 6);
    } finally {
        Pool.prototype.request = originalRequest;
    }
});

test('Dot segments cannot shorten a request path', async () => {
    const requests: RequestArgs[] = [];

    Pool.prototype.request = async function(opts: RequestArgs): Promise<Dispatcher.ResponseData> {
        requests.push(opts);

        return {
            statusCode: 200,
            headers: { 'content-type': 'application/json' },
            body: Readable.from([Buffer.from(JSON.stringify({ version: '3', type: 'Mission', data: [] }))]),
            trailers: {}
        } as unknown as Dispatcher.ResponseData;
    };

    try {
        const api = new TAKAPI(new URL('https://tak.example.com:8443'), new APIAuthCertificate('cert', 'key'));

        await api.Certificate.get(TRAVERSAL);
        await api.Certificate.get('37:CA:5A');
        await api.Certificate.revokeIds([TRAVERSAL]);

        assert.deepEqual(requests.map((req) => req.path.split('?')[0]), [
            `/Marti/api/certadmin/cert/${ENCODED}`,
            '/Marti/api/certadmin/cert/37:CA:5A',
            `/Marti/api/certadmin/cert/revoke/${ENCODED}`,
        ]);

        for (const value of ['.', '..']) {
            await assert.rejects(api.Certificate.get(value), /Invalid path segment/);
            await assert.rejects(api.Certificate.download(value), /Invalid path segment/);
            await assert.rejects(api.Certificate.revoke(value), /Invalid path segment/);
            await assert.rejects(api.Certificate.deleteIds([value]), /Invalid path segment/);
            await assert.rejects(api.Mission.get(value, {}), /Invalid path segment/);
            await assert.rejects(api.Mission.getGuid(value, {}), /Invalid path segment/);
            await assert.rejects(api.Mission.subscriptions(value), /Invalid path segment/);
            await assert.rejects(api.MissionProperty.list(value), /Invalid path segment/);
            await assert.rejects(api.CITrap.get(value, { clientUid: 'uid' }), /Invalid path segment/);
            await assert.rejects(api.ExCheck.templateGet(value, { clientUid: 'uid' }), /Invalid path segment/);
            await assert.rejects(api.Query.single(value), /Invalid path segment/);
            await assert.rejects(api.UserManagement.userGroups(value), /Invalid path segment/);
        }

        assert.equal(requests.length, 3);
    } finally {
        Pool.prototype.request = originalRequest;
    }
});
