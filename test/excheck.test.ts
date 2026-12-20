import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { Client } from 'undici';
import type { Dispatcher } from 'undici';
import TAKAPI, { MissionSubscriberRole } from '../lib/api.js';
import { APIAuthCertificate } from '../lib/auth.js';
import {
    ExCheckColumnType,
    ExCheckTaskStatus,
    parseExCheckChecklist,
    parseExCheckTask,
    serializeExCheckChecklist,
    serializeExCheckTask
} from '../lib/api/excheck.js';

type RequestArgs = Parameters<Client['request']>[0];

// oxlint-disable-next-line typescript/unbound-method
const originalRequest = Client.prototype.request;

function mockResponse(body: string, contentType = 'application/xml', statusCode = 200): Dispatcher.ResponseData {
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

const TASK_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<checklistTask>
    <lineBreak>false</lineBreak>
    <bgColor></bgColor>
    <number>2</number>
    <uid>task-2</uid>
    <value>Fuel &amp; oil</value>
    <value>Crew Chief</value>
    <status>Complete (late)</status>
    <completeBy>ALPHA</completeBy>
    <completeDTG>2026-12-18T10:05:00.000Z</completeDTG>
    <notes><![CDATA[Topped <off>]]></notes>
</checklistTask>`;

const CHECKLIST_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<checklist>
    <checklistDetails>
        <name>Preflight</name>
        <uid>check-1</uid>
        <description>Morning launch</description>
        <startTime>2026-12-18T10:00:00.000Z</startTime>
        <templateName>Aircraft Preflight</templateName>
        <creatorUid>ANDROID-1</creatorUid>
        <creatorCallsign>ALPHA</creatorCallsign>
        <missions>
            <mission>Wildfire</mission>
            <mission>Air Ops</mission>
        </missions>
    </checklistDetails>
    <checklistColumns>
        <checklistColumn>
            <columnName>Task</columnName>
            <columnType>LongString</columnType>
            <columnWidth>300</columnWidth>
            <columnBgColor></columnBgColor>
            <columnTextColor>#ffffff</columnTextColor>
            <columnEditable>false</columnEditable>
        </checklistColumn>
        <checklistColumn>
            <columnName>Owner</columnName>
            <columnType>List</columnType>
            <columnWidth>120</columnWidth>
            <columnBgColor></columnBgColor>
            <columnTextColor></columnTextColor>
            <columnEditable>true</columnEditable>
            <columnItems>Pilot</columnItems>
            <columnItems>Crew Chief</columnItems>
        </checklistColumn>
    </checklistColumns>
    <checklistTasks>
        <checklistTask>
            <lineBreak>true</lineBreak>
            <bgColor>#333333</bgColor>
            <number>1</number>
            <uid>task-1</uid>
            <value></value>
            <lineBreakText>Exterior</lineBreakText>
        </checklistTask>
        ${TASK_XML.split('\n').slice(1).join('\n')}
    </checklistTasks>
</checklist>`;

const TASK = {
    uid: 'task-2',
    number: 2,
    lineBreak: false,
    bgColor: '',
    value: ['Fuel & oil', 'Crew Chief'],
    status: ExCheckTaskStatus.COMPLETE_LATE,
    completeBy: 'ALPHA',
    completeDTG: '2026-12-18T10:05:00.000Z',
    notes: 'Topped <off>'
};

const CHECKLIST = {
    details: {
        name: 'Preflight',
        uid: 'check-1',
        description: 'Morning launch',
        startTime: '2026-12-18T10:00:00.000Z',
        templateName: 'Aircraft Preflight',
        creatorUid: 'ANDROID-1',
        creatorCallsign: 'ALPHA',
        missions: ['Wildfire', 'Air Ops']
    },
    columns: [{
        columnName: 'Task',
        columnType: ExCheckColumnType.LONG_STRING,
        columnWidth: 300,
        columnBgColor: '',
        columnTextColor: '#ffffff',
        columnEditable: false
    }, {
        columnName: 'Owner',
        columnType: ExCheckColumnType.LIST,
        columnWidth: 120,
        columnBgColor: '',
        columnTextColor: '',
        columnEditable: true,
        columnItems: ['Pilot', 'Crew Chief']
    }],
    tasks: [{
        uid: 'task-1',
        number: 1,
        lineBreak: true,
        bgColor: '#333333',
        value: [''],
        lineBreakText: 'Exterior'
    }, TASK]
};

test('parseExCheckChecklist & parseExCheckTask read the TAK Server documents', () => {
    assert.deepEqual(parseExCheckChecklist(CHECKLIST_XML), CHECKLIST);
    assert.deepEqual(parseExCheckTask(TASK_XML), TASK);

    assert.throws(() => parseExCheckChecklist(TASK_XML), /without a checklist element/);
});

test('serializers round trip and emit elements in schema order', () => {
    assert.deepEqual(parseExCheckChecklist(serializeExCheckChecklist(CHECKLIST)), CHECKLIST);
    assert.deepEqual(parseExCheckTask(serializeExCheckTask(TASK)), TASK);

    const names = [...serializeExCheckTask(TASK).matchAll(/<([a-zA-Z]+)[>/]/g)].map((m) => m[1]);
    assert.deepEqual(names, [
        'checklistTask', 'lineBreak', 'bgColor', 'number', 'uid', 'value', 'value',
        'status', 'completeBy', 'completeDTG', 'notes'
    ]);

    const details = serializeExCheckChecklist({ details: { missions: [] }, columns: [], tasks: [] });
    assert.match(details, /<checklistDetails><name><\/name><uid><\/uid><description><\/description><startTime><\/startTime><templateName><\/templateName><creatorUid><\/creatorUid><creatorCallsign><\/creatorCallsign><missions\/><\/checklistDetails>/);
});

test('ExCheck templates: create, import, get, delete & tasks', async () => {
    const requests = mock((opts) => {
        if (opts.method === 'POST') return mockResponse('tmpl-1\n', 'text/plain');
        if (opts.method === 'GET' && opts.path.includes('/task/')) return mockResponse(TASK_XML, 'text/plain');
        if (opts.method === 'GET') return mockResponse(CHECKLIST_XML);
        return mockResponse('', 'text/plain');
    });

    try {
        const opts = { clientUid: 'ANDROID-1' };

        assert.equal(await api().ExCheck.templateCreate(CHECKLIST, opts), 'tmpl-1');
        assert.equal(await api().ExCheck.templateImport('Task\nLongString\nFuel', {
            ...opts, name: 'Pre flight', description: 'Daily', callsign: 'ALPHA'
        }), 'tmpl-1');
        assert.deepEqual(await api().ExCheck.templateGet('tmpl-1', opts), CHECKLIST);
        await api().ExCheck.templateDelete('tmpl-1', opts);
        assert.deepEqual(await api().ExCheck.templateTaskGet('tmpl-1', 'task-2', opts), TASK);
        await api().ExCheck.templateTaskUpdate('tmpl-1', TASK, opts);
        await api().ExCheck.templateTaskDelete('tmpl-1', 'task-2', opts);

        assert.deepEqual(requests.map((req) => `${req.method} ${req.path}`), [
            'POST /Marti/api/excheck/template?clientUid=ANDROID-1',
            'POST /Marti/api/excheck/template?clientUid=ANDROID-1&name=Pre+flight&description=Daily&callsign=ALPHA',
            'GET /Marti/api/excheck/template/tmpl-1?clientUid=ANDROID-1',
            'DELETE /Marti/api/excheck/template/tmpl-1?clientUid=ANDROID-1',
            'GET /Marti/api/excheck/template/tmpl-1/task/task-2?clientUid=ANDROID-1',
            'PUT /Marti/api/excheck/template/tmpl-1/task/task-2?clientUid=ANDROID-1',
            'DELETE /Marti/api/excheck/template/tmpl-1/task/task-2?clientUid=ANDROID-1'
        ]);

        assert.deepEqual(requests[0].headers, { 'Content-Type': 'application/xml' });
        assert.deepEqual(parseExCheckChecklist(requests[0].body as string), CHECKLIST);

        assert.deepEqual(requests[1].headers, { 'Content-Type': 'text/csv' });
        assert.equal(requests[1].body, 'Task\nLongString\nFuel');

        assert.deepEqual(requests[5].headers, { 'Content-Type': 'application/xml' });
        assert.deepEqual(parseExCheckTask(requests[5].body as string), TASK);
    } finally {
        Client.prototype.request = originalRequest;
    }
});

test('ExCheck checklists: start, create, active, get, stop, delete & tasks', async () => {
    const requests = mock((opts) => {
        if (opts.path.includes('/checklist/active')) {
            return mockResponse('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><checklists>'
                + '<checklist><checklistDetails><name>Preflight</name><uid>check-1</uid> </checklistDetails><checklistColumns/><checklistTasks/></checklist>'
                + '<checklist><checklistDetails><name>Shutdown</name><uid>check-2</uid><missions><mission>Wildfire</mission></missions> </checklistDetails><checklistColumns/><checklistTasks/></checklist>'
                + '</checklists>');
        }

        if (opts.path.includes('/start')) return mockResponse(CHECKLIST_XML);
        if (opts.method === 'POST' && opts.path.includes('/checklist?')) return mockResponse('check-1', 'text/plain');
        if (opts.method === 'GET' && opts.path.includes('/task/empty')) return mockResponse('', 'text/plain');
        if (opts.method === 'GET' && opts.path.includes('/task/')) return mockResponse(TASK_XML, 'text/plain');
        if (opts.method === 'GET') return mockResponse(CHECKLIST_XML);
        return mockResponse('', 'text/plain');
    });

    try {
        const opts = { clientUid: 'ANDROID-1' };

        assert.deepEqual(await api().ExCheck.start('tmpl-1', {
            ...opts,
            callsign: 'ALPHA',
            name: 'Preflight',
            description: 'Morning launch',
            startTime: '2026-12-18T10:00:00.000Z',
            defaultRole: MissionSubscriberRole.MISSION_SUBSCRIBER
        }), CHECKLIST);
        assert.equal(await api().ExCheck.create(CHECKLIST, opts), 'check-1');
        assert.deepEqual(await api().ExCheck.active(opts), [
            { details: { name: 'Preflight', uid: 'check-1', missions: [] }, columns: [], tasks: [] },
            { details: { name: 'Shutdown', uid: 'check-2', missions: ['Wildfire'] }, columns: [], tasks: [] }
        ]);
        assert.deepEqual(await api().ExCheck.get('check-1'), CHECKLIST);
        assert.deepEqual(await api().ExCheck.get('check-1', { clientUid: 'ANDROID-1', token: 'abc' }), CHECKLIST);
        await api().ExCheck.stop('check-1', opts);
        await api().ExCheck.delete('check-1', opts);
        assert.deepEqual(await api().ExCheck.taskGet('check-1', 'task-2', opts), TASK);
        await api().ExCheck.taskUpdate('check-1', TASK, opts);
        await api().ExCheck.taskDelete('check-1', 'task-2', opts);
        await assert.rejects(api().ExCheck.taskGet('check-1', 'empty', opts), (err: { status?: number }) => err.status === 404);

        assert.deepEqual(requests.map((req) => `${req.method} ${req.path}`), [
            'POST /Marti/api/excheck/tmpl-1/start?clientUid=ANDROID-1&callsign=ALPHA&name=Preflight&description=Morning+launch&startTime=2026-12-18T10%3A00%3A00.000Z&defaultRole=MISSION_SUBSCRIBER',
            'POST /Marti/api/excheck/checklist?clientUid=ANDROID-1',
            'GET /Marti/api/excheck/checklist/active?clientUid=ANDROID-1',
            'GET /Marti/api/excheck/checklist/check-1',
            'GET /Marti/api/excheck/checklist/check-1?clientUid=ANDROID-1&token=abc',
            'POST /Marti/api/excheck/check-1/stop?clientUid=ANDROID-1',
            'DELETE /Marti/api/excheck/checklist/check-1?clientUid=ANDROID-1',
            'GET /Marti/api/excheck/checklist/check-1/task/task-2?clientUid=ANDROID-1',
            'PUT /Marti/api/excheck/checklist/check-1/task/task-2?clientUid=ANDROID-1',
            'DELETE /Marti/api/excheck/checklist/check-1/task/task-2?clientUid=ANDROID-1',
            'GET /Marti/api/excheck/checklist/check-1/task/empty?clientUid=ANDROID-1'
        ]);

        assert.deepEqual(parseExCheckChecklist(requests[1].body as string), CHECKLIST);
        assert.deepEqual(parseExCheckTask(requests[8].body as string), TASK);
    } finally {
        Client.prototype.request = originalRequest;
    }
});

test('ExCheck status & Data Sync references', async () => {
    const requests = mock((opts) => {
        if (opts.path.includes('missing')) return mockResponse('', 'text/plain', 404);
        if (opts.path.includes('/status')) return mockResponse('<html><body><h2>Checklist : Preflight</h2></body></html>', 'text/html');
        return mockResponse('', 'text/plain');
    });

    try {
        const opts = { clientUid: 'ANDROID-1' };

        assert.match(await api().ExCheck.status('check-1'), /Checklist : Preflight/);
        await api().ExCheck.missionAdd('check-1', 'Air Ops', { ...opts, password: 'secret' });
        await api().ExCheck.missionRemove('check-1', 'Air Ops', opts);

        assert.deepEqual(requests.map((req) => `${req.method} ${req.path}`), [
            'GET /Marti/api/excheck/checklist/check-1/status',
            'PUT /Marti/api/excheck/checklist/check-1/mission/Air%20Ops?clientUid=ANDROID-1&password=secret',
            'DELETE /Marti/api/excheck/checklist/check-1/mission/Air%20Ops?clientUid=ANDROID-1'
        ]);

        await assert.rejects(api().ExCheck.get('missing'), (err: { status?: number }) => err.status === 404);
    } finally {
        Client.prototype.request = originalRequest;
    }
});
