import Err from '@openaddresses/batch-error';
import type { Element } from '@tak-ps/xml-js';
import { Type, Static } from '@sinclair/typebox';
import { Readable } from 'node:stream';
import Commands, { CommandOutputFormat, type ParsedArgs } from '../commands.js';
import { typed, type RawResponse } from '../utils/typed.js';
import { parseRoot, element, serialize } from '../utils/xml.js';
import { segment } from '../utils/segment.js';

const NullableString = Type.Union([Type.String(), Type.Null()]);

/** A report as returned by the CI-TRAP search - the template body is only available from `get()` */
export const CITrapReportSummary = Type.Object({
    id: Type.String(),
    type: NullableString,
    title: NullableString,
    userCallsign: NullableString,
    userDescription: NullableString,
    dateTime: Type.String({
        description: 'TAK Server formats this with unpadded milliseconds (`.5Z` is 5 ms)'
    }),
    dateTimeDescription: NullableString,
    location: Type.Union([Type.String(), Type.Null()], {
        description: 'WKT geometry in EPSG:4326'
    }),
    locationDescription: NullableString,
    eventScale: NullableString,
    importance: NullableString,
    status: Type.Optional(Type.String())
});

export const CITrapListInput = Type.Object({
    keywords: Type.Optional(Type.Array(Type.String(), {
        description: 'Case-insensitive regex fragments matched against type, title, callsign, descriptions, scale, importance & id. A report matching any keyword is returned'
    })),
    bbox: Type.Optional(Type.Tuple([Type.Number(), Type.Number(), Type.Number(), Type.Number()], {
        description: 'Restrict to reports intersecting [minLon, minLat, maxLon, maxLat]'
    })),
    startTime: Type.Optional(Type.String({ description: 'ISO 8601 earliest report time (inclusive)' })),
    endTime: Type.Optional(Type.String({ description: 'ISO 8601 latest report time (inclusive)' })),
    maxReportCount: Type.Optional(Type.Integer({ minimum: 0, description: 'Reports are returned newest first' })),
    type: Type.Optional(Type.Array(Type.String(), { description: 'Exact report types' })),
    callsign: Type.Optional(Type.Array(Type.String(), { description: 'Exact user callsigns' })),
    subscribe: Type.Optional(Type.Boolean({
        description: 'Subscribe `clientUid` to the mission of every returned report'
    })),
    clientUid: Type.Optional(Type.String())
});

export const CITrapReportOptions = Type.Object({
    clientUid: Type.String({
        description: 'Required by TAK Server. Reading or filing a report subscribes this UID to the mission named after the report'
    })
});

export const CITrapAttachmentOptions = Type.Composite([CITrapReportOptions, Type.Object({
    name: Type.String({ description: 'File name of the attachment inside the Mission Package' })
})]);

export const CITrapCreateResponse = Type.Object({
    id: Type.String()
});

export const CITrapOption = Type.Object({
    kind: Type.Literal('option'),
    id: Type.Optional(Type.String()),
    title: Type.Optional(Type.String()),
    type: Type.Optional(Type.String()),
    value: Type.Optional(Type.String()),
    required: Type.Optional(Type.Boolean()),
    selected: Type.Optional(Type.Boolean()),
    constraint: Type.Optional(Type.String()),
    unitOptions: Type.Optional(Type.String()),
    unitValue: Type.Optional(Type.String()),
    spinnerOptions: Type.Optional(Type.String()),
    spinnerValue: Type.Optional(Type.String()),
    prompt: Type.Optional(Type.String()),
    drawMapItem: Type.Optional(Type.Boolean()),
    useReportLocation: Type.Optional(Type.String()),
    source: Type.Optional(Type.String()),
    destination: Type.Optional(Type.String()),
    plugin: Type.Optional(Type.String()),
    uri: Type.Optional(Type.String()),
    format: Type.Optional(Type.String()),
    displayType: Type.Optional(Type.String())
});

export const CITrapSection = Type.Recursive((Self) => Type.Object({
    kind: Type.Literal('section'),
    id: Type.Optional(Type.String()),
    title: Type.Optional(Type.String()),
    type: Type.Optional(Type.String()),
    role: Type.Optional(Type.String()),
    invert: Type.Optional(Type.Boolean()),
    selected: Type.Optional(Type.Boolean()),
    children: Type.Array(Type.Union([
        CITrapOption,
        Self,
        Type.Object({
            kind: Type.Literal('list'),
            title: Type.Optional(Type.String()),
            type: Type.Optional(Type.String()),
            multiple: Type.Optional(Type.Boolean()),
            children: Type.Array(Type.Union([CITrapOption, Self]))
        })
    ]))
}), { $id: 'CITrapSection' });

export const CITrapReport = Type.Object({
    id: Type.Optional(Type.String()),
    type: Type.Optional(Type.String()),
    title: Type.Optional(Type.String()),
    userCallsign: Type.Optional(Type.String()),
    userDescription: Type.Optional(Type.String()),
    dateTime: Type.Optional(Type.String({
        description: 'Written by the reporting client as `yyyy-MM-ddTHH:mm:ss.SSS` without a zone'
    })),
    dateTimeDescription: Type.Optional(Type.String()),
    location: Type.Optional(Type.String({ description: 'WKT geometry in EPSG:4326' })),
    locationDescription: Type.Optional(Type.String()),
    tags: Type.Optional(Type.String()),
    eventScale: Type.Optional(Type.String()),
    scaleDescription: Type.Optional(Type.String()),
    importance: Type.Optional(Type.String()),
    status: Type.Optional(Type.String()),
    warning: Type.Optional(Type.String()),
    tak: Type.Optional(Type.String()),
    sections: Type.Array(CITrapSection)
});

type Section = Static<typeof CITrapSection>;
type SectionChild = Section['children'][number];
type List = Extract<SectionChild, { kind: 'list' }>;
type Option = Static<typeof CITrapOption>;

const REPORT_STRINGS = [
    'id', 'type', 'title', 'userCallsign', 'userDescription', 'dateTime', 'dateTimeDescription',
    'location', 'locationDescription', 'tags', 'eventScale', 'scaleDescription', 'importance',
    'status', 'warning', 'tak'
] as const;

const SECTION_STRINGS = ['id', 'title', 'type', 'role'] as const;
const SECTION_BOOLEANS = ['invert', 'selected'] as const;

const LIST_STRINGS = ['title', 'type'] as const;
const LIST_BOOLEANS = ['multiple'] as const;

const OPTION_STRINGS = [
    'id', 'title', 'type', 'value', 'constraint', 'unitOptions', 'unitValue', 'spinnerOptions',
    'spinnerValue', 'prompt', 'useReportLocation', 'source', 'destination', 'plugin', 'uri',
    'format', 'displayType'
] as const;
const OPTION_BOOLEANS = ['required', 'selected', 'drawMapItem'] as const;

function attributes<S extends string, B extends string>(
    el: Element,
    strings: readonly S[],
    booleans: readonly B[]
): Partial<Record<S, string> & Record<B, boolean>> {
    const out: Record<string, string | boolean> = {};
    const attrs = el.attributes ?? {};

    for (const key of strings) {
        const value = attrs[key];
        if (value !== undefined) out[key] = String(value);
    }

    for (const key of booleans) {
        const value = attrs[key];
        if (value !== undefined) out[key] = ['true', '1'].includes(String(value).trim());
    }

    return typed(out);
}

function parseOption(el: Element): Option {
    return { kind: 'option', ...attributes(el, OPTION_STRINGS, OPTION_BOOLEANS) };
}

function parseList(el: Element): List {
    const children: List['children'] = [];

    for (const child of el.elements ?? []) {
        if (child.name === 'option') children.push(parseOption(child));
        else if (child.name === 'section') children.push(parseSection(child));
    }

    return { kind: 'list', ...attributes(el, LIST_STRINGS, LIST_BOOLEANS), children };
}

function parseSection(el: Element): Section {
    const children: Section['children'] = [];

    for (const child of el.elements ?? []) {
        if (child.name === 'option') children.push(parseOption(child));
        else if (child.name === 'list') children.push(parseList(child));
        else if (child.name === 'section') children.push(parseSection(child));
    }

    return { kind: 'section', ...attributes(el, SECTION_STRINGS, SECTION_BOOLEANS), children };
}

/**
 * Parse a CI-TRAP report XML document, keeping sections, lists & options in document order
 */
export function parseCITrapReport(xml: string): Static<typeof CITrapReport> {
    const root = parseRoot(xml, 'report', 'CI-TRAP report');

    return {
        ...attributes(root, REPORT_STRINGS, []),
        sections: (root.elements ?? [])
            .filter((el) => el.name === 'section')
            .map((el) => parseSection(el))
    };
}

function serializeAttributes(
    node: Record<string, unknown>,
    keys: readonly string[]
): Record<string, string> {
    const out: Record<string, string> = {};

    for (const key of keys) {
        const value = node[key];
        if (typeof value === 'string' || typeof value === 'boolean') out[key] = String(value);
    }

    return out;
}

function serializeNode(node: SectionChild): Element {
    if (node.kind === 'option') {
        return element('option', [], serializeAttributes(node, [...OPTION_STRINGS, ...OPTION_BOOLEANS]));
    }

    const keys = node.kind === 'list'
        ? [...LIST_STRINGS, ...LIST_BOOLEANS]
        : [...SECTION_STRINGS, ...SECTION_BOOLEANS];

    return element(node.kind, node.children.map((child) => serializeNode(child)), serializeAttributes(node, keys));
}

/**
 * Serialize a report into the XML document stored by TAK Server
 */
export function serializeCITrapReport(report: Static<typeof CITrapReport>): string {
    return serialize(element(
        'report',
        report.sections.map((section) => serializeNode(section)),
        serializeAttributes(report, REPORT_STRINGS)
    ));
}

function timestamp(name: string, value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) throw new Err(400, null, `${name} is not a valid date`);
    return date.toISOString();
}

/**
 * Read & write reports filed with the TAK Reports (CI-TRAP) plugin
 *
 * TAK Server filters every call by the groups of the calling credentials
 */
export default class CITrapCommands extends Commands {
    schema = {
        list: {
            description: 'Search CI-TRAP Reports',
            params: Type.Object({}),
            query: Type.Object({}),
            formats: [ CommandOutputFormat.JSON ]
        }
    }

    async cli(args: ParsedArgs): Promise<object | string> {
        if (args._[3] === 'list') {
            return this.list();
        }

        throw new Error('Unsupported Subcommand');
    }

    async list(
        query: Static<typeof CITrapListInput> = {}
    ): Promise<Array<Static<typeof CITrapReportSummary>>> {
        const url = new URL(`/Marti/api/citrap`, this.api.url);

        if (query.keywords && query.keywords.length > 0) url.searchParams.append('keywords', query.keywords.join(','));
        if (query.bbox) url.searchParams.append('bbox', query.bbox.join(','));
        if (query.startTime) url.searchParams.append('startTime', timestamp('startTime', query.startTime));
        if (query.endTime) url.searchParams.append('endTime', timestamp('endTime', query.endTime));
        if (query.maxReportCount !== undefined) url.searchParams.append('maxReportCount', String(query.maxReportCount));
        if (query.type && query.type.length > 0) url.searchParams.append('type', query.type.join(','));
        if (query.callsign && query.callsign.length > 0) url.searchParams.append('callsign', query.callsign.join(','));

        if (query.subscribe) {
            if (!query.clientUid) throw new Err(400, null, 'clientUid must be set when subscribing to reports');
            url.searchParams.append('subscribe', 'true');
        }

        if (query.clientUid) url.searchParams.append('clientUid', query.clientUid);

        const res: unknown = await this.api.fetch(url, {
            method: 'GET',
            headers: {
                Accept: 'application/json'
            }
        });

        if (typeof res !== 'string') return typed<Array<Static<typeof CITrapReportSummary>>>(res);

        try {
            return typed<Array<Static<typeof CITrapReportSummary>>>(JSON.parse(res));
        } catch (err) {
            throw new Err(502, err instanceof Error ? err : new Error(String(err)), 'TAK Server returned an unparsable CI-TRAP report list');
        }
    }

    /**
     * Get a report with its template sections parsed
     */
    async get(
        id: string,
        opts: Static<typeof CITrapReportOptions>
    ): Promise<Static<typeof CITrapReport>> {
        const xml = await this.xml(id, opts);

        return parseCITrapReport(xml);
    }

    /**
     * Get the report XML as stored by TAK Server
     */
    async xml(
        id: string,
        opts: Static<typeof CITrapReportOptions>
    ): Promise<string> {
        const res = await this.#report(id, opts, 'application/xml');

        return res.text();
    }

    /**
     * Download the report Mission Package - a zip of the report XML and its attachments
     */
    async download(
        id: string,
        opts: Static<typeof CITrapReportOptions>
    ): Promise<Readable> {
        const res = await this.#report(id, opts, 'application/zip');

        return typed(res.body);
    }

    /**
     * File a report from its Mission Package - a zip holding the report XML and any attachments
     *
     * A package whose report id already exists updates that report
     */
    async create(
        body: Readable | Buffer,
        opts: Static<typeof CITrapReportOptions>
    ): Promise<Static<typeof CITrapCreateResponse>> {
        const url = new URL(`/Marti/api/citrap`, this.api.url);
        url.searchParams.append('clientUid', opts.clientUid);

        const res: unknown = await this.api.fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/zip'
            },
            body
        });

        if (typeof res !== 'string') return typed<Static<typeof CITrapCreateResponse>>(res);

        try {
            return typed<Static<typeof CITrapCreateResponse>>(JSON.parse(res));
        } catch (err) {
            throw new Err(502, err instanceof Error ? err : new Error(String(err)), 'TAK Server returned an unparsable CI-TRAP create response');
        }
    }

    /**
     * Replace a report
     *
     * A report or XML string replaces the report document & keeps existing attachments,
     * a Mission Package replaces the document and the attachments
     */
    async update(
        id: string,
        body: Static<typeof CITrapReport> | string | Readable | Buffer,
        opts: Static<typeof CITrapReportOptions>
    ): Promise<void> {
        const url = new URL(`/Marti/api/citrap/${segment(id)}`, this.api.url);
        url.searchParams.append('clientUid', opts.clientUid);

        let payload: string | Readable | Buffer;
        let type = 'application/xml';

        if (body instanceof Readable || Buffer.isBuffer(body)) {
            payload = body;
            type = 'application/zip';
        } else if (typeof body === 'string') {
            payload = body;
        } else {
            payload = serializeCITrapReport(body);
        }

        await this.api.fetch(url, {
            method: 'PUT',
            headers: {
                'Content-Type': type
            },
            body: payload
        });
    }

    /**
     * Add a file to the Mission Package of a report
     */
    async attach(
        id: string,
        opts: Static<typeof CITrapAttachmentOptions>,
        body: Readable | Buffer
    ): Promise<void> {
        if (/[=\r\n]/.test(opts.name)) throw new Err(400, null, 'Attachment name cannot contain = or line breaks');

        const url = new URL(`/Marti/api/citrap/${segment(id)}/attachment`, this.api.url);
        url.searchParams.append('clientUid', opts.clientUid);

        await this.api.fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/octet-stream',
                'Content-Disposition': `attachment; filename=${opts.name}`
            },
            body
        });
    }

    async delete(
        id: string,
        opts: Static<typeof CITrapReportOptions>
    ): Promise<void> {
        const url = new URL(`/Marti/api/citrap/${segment(id)}`, this.api.url);
        url.searchParams.append('clientUid', opts.clientUid);

        await this.api.fetch(url, {
            method: 'DELETE'
        });
    }

    async #report(
        id: string,
        opts: Static<typeof CITrapReportOptions>,
        accept: string
    ): Promise<RawResponse> {
        const url = new URL(`/Marti/api/citrap/${segment(id)}`, this.api.url);
        url.searchParams.append('clientUid', opts.clientUid);

        const res: RawResponse = typed(await this.api.fetch(url, {
            method: 'GET',
            headers: {
                Accept: accept
            }
        }, true));

        if (res.status === 404) throw new Err(404, null, 'CI-TRAP Report Not Found');

        if (res.status < 200 || res.status >= 400) {
            const body = await res.text().catch(() => '');
            throw new Err(res.status, null, body || `Status Code: ${res.status}`);
        }

        return res;
    }
}
