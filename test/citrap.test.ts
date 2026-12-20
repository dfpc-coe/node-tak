import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { Client } from 'undici';
import type { Dispatcher } from 'undici';
import TAKAPI from '../lib/api.js';
import { APIAuthCertificate } from '../lib/auth.js';
import { parseCITrapReport, serializeCITrapReport } from '../lib/api/citrap.js';

type RequestArgs = Parameters<Client['request']>[0];

// oxlint-disable-next-line typescript/unbound-method
const originalRequest = Client.prototype.request;

function mockResponse(body: string, contentType: string, statusCode = 200): Dispatcher.ResponseData {
    return {
        statusCode,
        headers: { 'content-type': contentType },
        body: Readable.from([Buffer.from(body)]),
        trailers: {}
    } as unknown as Dispatcher.ResponseData;
}

function mock(fn: (opts: RequestArgs) => Dispatcher.ResponseData): RequestArgs[] {
    const requests: RequestArgs[] = [];

    Client.prototype.request = async function(opts: RequestArgs): Promise<Dispatcher.ResponseData> {
        requests.push(opts);
        return fn(opts);
    };

    return requests;
}

function api(): TAKAPI {
    return new TAKAPI(new URL('https://tak.example.com:8443'), new APIAuthCertificate('cert', 'key'));
}

const SUMMARY = {
    id: 'a1b2',
    type: 'Spot Report',
    title: 'Bridge Out',
    userCallsign: 'ALPHA',
    userDescription: null,
    dateTime: '2026-12-18T10:00:00.0Z',
    dateTimeDescription: null,
    location: 'POINT(-105.1 39.7)',
    locationDescription: null,
    eventScale: null,
    importance: 'High',
    status: 'Open'
};

const XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<report id="a1b2" type="Spot Report" title="Bridge Out" userCallsign="ALPHA" dateTime="2026-12-18T10:00:00.000" location="POINT(-105.1 39.7)" status="Open" tags="bridge,road">
    <section title="Details" id="details">
        <option title="Passable" type="checkbox" selected="false" required="true"/>
        <list title="Hazards" multiple="true">
            <option title="Water" selected="true"/>
            <section title="Other">
                <option title="Notes" type="text" value="Debris &amp; mud"/>
            </section>
        </list>
        <section title="Nested" invert="true"/>
        <option title="Width" value="4" unitValue="m"/>
    </section>
    <section title="Empty"/>
</report>`;

test('CITrap.list serialises the search and parses a JSON body served as text', async () => {
    const requests = mock(() => mockResponse(JSON.stringify([SUMMARY]), 'text/plain;charset=UTF-8'));

    try {
        const reports = await api().CITrap.list({
            keywords: ['bridge', 'flood'],
            bbox: [-106, 39, -104, 40],
            startTime: '2026-12-01T00:00:00Z',
            endTime: '2026-12-18T12:00:00-07:00',
            maxReportCount: 25,
            type: ['Spot Report'],
            callsign: ['ALPHA', 'BRAVO']
        });

        assert.deepEqual(reports, [SUMMARY]);

        const url = new URL(requests[0].path, 'https://tak.example.com:8443');
        assert.equal(url.pathname, '/Marti/api/citrap');
        assert.deepEqual(Object.fromEntries(url.searchParams), {
            keywords: 'bridge,flood',
            bbox: '-106,39,-104,40',
            startTime: '2026-12-01T00:00:00.000Z',
            endTime: '2026-12-18T19:00:00.000Z',
            maxReportCount: '25',
            type: 'Spot Report',
            callsign: 'ALPHA,BRAVO'
        });
        assert.deepEqual(requests[0].headers, { Accept: 'application/json' });
    } finally {
        Client.prototype.request = originalRequest;
    }
});

test('CITrap.list rejects bad dates and subscribe without a clientUid before any request', async () => {
    const requests = mock(() => mockResponse('[]', 'application/json'));

    try {
        await assert.rejects(api().CITrap.list({ startTime: 'yesterday' }), /startTime is not a valid date/);
        await assert.rejects(api().CITrap.list({ subscribe: true }), /clientUid must be set/);
        assert.equal(requests.length, 0);

        assert.deepEqual(await api().CITrap.list({ subscribe: true, clientUid: 'ANDROID-1' }), []);
        assert.equal(requests[0].path, '/Marti/api/citrap?subscribe=true&clientUid=ANDROID-1');
    } finally {
        Client.prototype.request = originalRequest;
    }
});

test('CITrap.get requests XML and keeps template children in document order', async () => {
    const requests = mock(() => mockResponse(XML, 'application/xml'));

    try {
        const report = await api().CITrap.get('a1b2', { clientUid: 'ANDROID-1' });

        assert.equal(requests[0].path, '/Marti/api/citrap/a1b2?clientUid=ANDROID-1');
        assert.deepEqual(requests[0].headers, { Accept: 'application/xml' });

        assert.deepEqual(report, {
            id: 'a1b2',
            type: 'Spot Report',
            title: 'Bridge Out',
            userCallsign: 'ALPHA',
            dateTime: '2026-12-18T10:00:00.000',
            location: 'POINT(-105.1 39.7)',
            tags: 'bridge,road',
            status: 'Open',
            sections: [{
                kind: 'section',
                id: 'details',
                title: 'Details',
                children: [{
                    kind: 'option', title: 'Passable', type: 'checkbox', required: true, selected: false
                }, {
                    kind: 'list',
                    title: 'Hazards',
                    multiple: true,
                    children: [{
                        kind: 'option', title: 'Water', selected: true
                    }, {
                        kind: 'section',
                        title: 'Other',
                        children: [{ kind: 'option', title: 'Notes', type: 'text', value: 'Debris & mud' }]
                    }]
                }, {
                    kind: 'section', title: 'Nested', invert: true, children: []
                }, {
                    kind: 'option', title: 'Width', value: '4', unitValue: 'm'
                }]
            }, {
                kind: 'section', title: 'Empty', children: []
            }]
        });
    } finally {
        Client.prototype.request = originalRequest;
    }
});

test('CITrap.xml & download surface TAK Server status codes', async () => {
    const requests = mock((opts) => {
        const accept = (opts.headers as Record<string, string>).Accept;
        if (opts.path.includes('missing')) return mockResponse('', 'text/plain', 404);
        if (opts.path.includes('broken')) return mockResponse('', 'text/plain', 500);
        return mockResponse(accept === 'application/zip' ? 'PK' : XML, accept);
    });

    try {
        assert.equal(await api().CITrap.xml('a1b2', { clientUid: 'u' }), XML);

        const zip = await api().CITrap.download('a/b', { clientUid: 'u' });
        const chunks: Buffer[] = [];
        for await (const chunk of zip) chunks.push(chunk as Buffer);
        assert.equal(Buffer.concat(chunks).toString(), 'PK');
        assert.equal(requests[1].path, '/Marti/api/citrap/a%2Fb?clientUid=u');
        assert.deepEqual(requests[1].headers, { Accept: 'application/zip' });

        await assert.rejects(api().CITrap.xml('missing', { clientUid: 'u' }), (err: { status?: number }) => err.status === 404);
        await assert.rejects(api().CITrap.download('broken', { clientUid: 'u' }), (err: { status?: number }) => err.status === 500);
    } finally {
        Client.prototype.request = originalRequest;
    }
});

test('parseCITrapReport rejects documents that are not a report', () => {
    assert.throws(() => parseCITrapReport('<reports/>'), /without a report element/);
    assert.throws(() => parseCITrapReport('<report'), (err: { status?: number, safe?: string }) => {
        return err.status === 502 && err.safe === 'TAK Server returned an unparsable CI-TRAP report';
    });
});

test('serializeCITrapReport round trips a parsed report', () => {
    const report = parseCITrapReport(XML);

    assert.deepEqual(parseCITrapReport(serializeCITrapReport(report)), report);
    assert.match(serializeCITrapReport(report), /value="Debris &amp; mud"/);
});

test('CITrap.create posts the Mission Package and parses the id served as text', async () => {
    const requests = mock(() => mockResponse('{"id":"a1b2"}', 'text/plain', 201));

    try {
        const pkg = Buffer.from('PK');

        assert.deepEqual(await api().CITrap.create(pkg, { clientUid: 'ANDROID-1' }), { id: 'a1b2' });

        assert.equal(requests[0].method, 'POST');
        assert.equal(requests[0].path, '/Marti/api/citrap?clientUid=ANDROID-1');
        assert.deepEqual(requests[0].headers, { 'Content-Type': 'application/zip' });
        assert.equal(requests[0].body, pkg);
    } finally {
        Client.prototype.request = originalRequest;
    }
});

test('CITrap.update sends reports & strings as XML and packages as zip', async () => {
    const requests = mock(() => mockResponse('', 'text/plain'));

    try {
        const report = parseCITrapReport(XML);
        const pkg = Readable.from([Buffer.from('PK')]);

        await api().CITrap.update('a1b2', report, { clientUid: 'u' });
        await api().CITrap.update('a1b2', XML, { clientUid: 'u' });
        await api().CITrap.update('a1b2', pkg, { clientUid: 'u' });

        for (const req of requests) {
            assert.equal(req.method, 'PUT');
            assert.equal(req.path, '/Marti/api/citrap/a1b2?clientUid=u');
        }

        assert.deepEqual(requests[0].headers, { 'Content-Type': 'application/xml' });
        assert.deepEqual(parseCITrapReport(requests[0].body as string), report);

        assert.deepEqual(requests[1].headers, { 'Content-Type': 'application/xml' });
        assert.equal(requests[1].body, XML);

        assert.deepEqual(requests[2].headers, { 'Content-Type': 'application/zip' });
        assert.equal(requests[2].body, pkg);
    } finally {
        Client.prototype.request = originalRequest;
    }
});

test('CITrap.attach names the file in Content-Disposition and delete removes the report', async () => {
    const requests = mock((opts) => mockResponse('', 'text/plain', opts.path.includes('missing') ? 404 : 200));

    try {
        const file = Buffer.from('jpeg');

        await api().CITrap.attach('a1b2', { clientUid: 'u', name: 'photo 1.jpg' }, file);

        assert.equal(requests[0].method, 'POST');
        assert.equal(requests[0].path, '/Marti/api/citrap/a1b2/attachment?clientUid=u');
        assert.deepEqual(requests[0].headers, {
            'Content-Type': 'application/octet-stream',
            'Content-Disposition': 'attachment; filename=photo 1.jpg'
        });
        assert.equal(requests[0].body, file);

        await assert.rejects(api().CITrap.attach('a1b2', { clientUid: 'u', name: 'a=b.jpg' }, file), /cannot contain =/);
        assert.equal(requests.length, 1);

        await api().CITrap.delete('a1b2', { clientUid: 'u' });
        assert.equal(requests[1].method, 'DELETE');
        assert.equal(requests[1].path, '/Marti/api/citrap/a1b2?clientUid=u');

        await assert.rejects(api().CITrap.delete('missing', { clientUid: 'u' }), (err: { status?: number }) => err.status === 404);
    } finally {
        Client.prototype.request = originalRequest;
    }
});
