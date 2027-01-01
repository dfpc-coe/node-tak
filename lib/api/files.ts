import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import nodePath from 'node:path';
import mime from 'mime';
import { FormData } from 'undici';
import Err from '@openaddresses/batch-error';
import Commands, { CommandOutputFormat, type ParsedArgs } from '../commands.js';
import { TAKList } from './types.js';
import { Type, Static } from '@sinclair/typebox';
import { segment } from '../utils/segment.js';
import { typed, type RawResponse } from '../utils/typed.js';

export const Content = Type.Object({
  UID: Type.String(),
  SubmissionDateTime: Type.String(),
  Keywords: Type.Array(Type.String()),
  MIMEType: Type.String(),
  SubmissionUser: Type.String(),
  PrimaryKey: Type.String(),
  Hash: Type.String(),
  CreatorUid: Type.String(),
  Name: Type.String()
});

export const TAKList_Content = TAKList(Type.Object({
    filename: Type.String(),
    keywords: Type.Array(Type.String()),
    mimeType: Type.String(),
    name: Type.String(),
    submissionTime: Type.String(),
    submitter: Type.String(),
    uid: Type.String(),
    size: Type.Integer(),
    hash: Type.String(),
    contentType: Type.Optional(Type.String()),
    creatorUid: Type.Optional(Type.String()),
    tool: Type.Optional(Type.String()),
    latitude: Type.Optional(Type.Number()),
    longitude: Type.Optional(Type.Number()),
    altitude: Type.Optional(Type.Number()),
    expiration: Type.Optional(Type.Integer()),
    groups: Type.Optional(Type.Array(Type.String())),
}));

export const FileListInput = Type.Object({
    /** Only Files attached to the Mission with exactly this name */
    mission: Type.Optional(Type.String()),
    /** Files with at least one keyword matching one of these regular expressions, ie: `missionpackage` for Data Packages */
    keyword: Type.Optional(Type.Union([Type.Array(Type.String()), Type.String()])),
    tool: Type.Optional(Type.String()),
    hash: Type.Optional(Type.String()),
    uid: Type.Optional(Type.String()),
    /** Case insensitive regular expression */
    name: Type.Optional(Type.String()),
    mimetype: Type.Optional(Type.String()),
    /** ISO 8601 */
    startTime: Type.Optional(Type.String()),
    /** ISO 8601 */
    endTime: Type.Optional(Type.String()),
    box: Type.Optional(Type.String()),
    circle: Type.Optional(Type.String()),
    minAltitude: Type.Optional(Type.Number()),
    maxAltitude: Type.Optional(Type.Number()),
});

/** A File as described by the TAK Server File Manager - every value is a string */
export const FileMetadata = Type.Object({
    Name: Type.String(),
    Hash: Type.String(),
    /** Human readable & rounded down, ie: `12kB` */
    Size: Type.String(),
    Time: Type.String(),
    User: Type.Optional(Type.String()),
    Creator: Type.Optional(Type.String()),
    MimeType: Type.Optional(Type.String()),
    Tool: Type.Optional(Type.String()),
    /** Comma separated */
    Keywords: Type.String(),
    /** Comma separated Group names */
    Groups: Type.String(),
    /** ISO 8601 without a timezone or `none` */
    Expiration: Type.String(),
});

export const TAKList_FileMetadata = TAKList(FileMetadata);

export const FileMetadataQuery = Type.Object({
    /** Only Files attached to the Mission with this name */
    mission: Type.Optional(Type.String()),
    /** Only Files attached to at least one Mission - TAK Server >= 5.9, older servers ignore it and return every File */
    missionFiles: Type.Optional(Type.Boolean()),
    /** Only Data Packages - ignored when `mission` or `missionFiles` is set */
    missionPackage: Type.Optional(Type.Boolean()),
    /** Case sensitive substring of the File name */
    name: Type.Optional(Type.String()),
    sort: Type.Optional(Type.Union([Type.Literal('name'), Type.Literal('updateTime'), Type.Literal('size')])),
    ascending: Type.Optional(Type.Boolean()),
    /** Zero indexed - only applied alongside `limit` */
    page: Type.Optional(Type.Integer({ minimum: 0 })),
    limit: Type.Optional(Type.Integer({ minimum: 1 })),
});

export const Config = Type.Object({
    uploadSizeLimit: Type.Integer()
})

export default class FileCommands extends Commands {
    schema = {
        list: {
            description: 'List Files',
            params: Type.Object({}),
            query: FileListInput,
            formats: [ CommandOutputFormat.JSON ]
        },
        metadata: {
            description: 'List Files through the File Manager',
            params: Type.Object({}),
            query: FileMetadataQuery,
            formats: [ CommandOutputFormat.JSON ]
        }
    }

    async cli(args: ParsedArgs): Promise<object | string> {
        if (args._[3] === 'metadata') {
            const list = await this.metadata({
                mission: typeof args.mission === 'string' ? args.mission : undefined,
                missionFiles: args.missionFiles === true || args.missionFiles === 'true' || undefined,
                missionPackage: args.missionPackage === true || args.missionPackage === 'true' || undefined,
                name: typeof args.name === 'string' ? args.name : undefined,
            });

            if (args.format === 'json') return list;

            return list.data.map((data) => {
                return `${data.Hash} ${data.Name}`;
            }).join('\n');
        }

        if (args._[3] === 'list') {
            const list = await this.list({
                mission: typeof args.mission === 'string' ? args.mission : undefined,
                keyword: typeof args.keyword === 'string' ? args.keyword : undefined,
                name: typeof args.name === 'string' ? args.name : undefined,
            });

            if (args.format === 'json') return list;

            return list.data.map((data) => {
                return data.filename;
            }).join('\n');
        }

        throw new Error('Unsupported Subcommand');
    }

    /**
     * Search Files, optionally limited to those attached to a Mission
     *
     * Files are filtered by the Groups of the caller alone - access to the Mission itself is not checked
     */
    async list(query: Static<typeof FileListInput> = {}): Promise<Static<typeof TAKList_Content>> {
        const url = new URL(`/Marti/api/sync/search`, this.api.url);

        let q: keyof Static<typeof FileListInput>;
        for (q in query) {
            const value = query[q];

            if (value === undefined) continue;

            if (Array.isArray(value)) {
                for (const v of value) {
                    url.searchParams.append(q, v);
                }
            } else {
                url.searchParams.append(q, String(value));
            }
        }

        return typed(await this.api.fetch(url, {
            method: 'GET'
        }));
    }

    /**
     * List Files through the File Manager, optionally limited to those attached to a Mission
     *
     * Files are filtered by the Groups of the caller alone - access to the Mission itself is not checked
     */
    async metadata(query: Static<typeof FileMetadataQuery> = {}): Promise<Static<typeof TAKList_FileMetadata>> {
        const url = new URL('/Marti/api/files/metadata', this.api.url);

        for (const [key, value] of Object.entries(query)) {
            if (value !== undefined) url.searchParams.append(key, String(value));
        }

        return typed(await this.api.fetch(url, {
            method: 'GET'
        }));
    }

    async meta(hash: string): Promise<string> {
        const url = new URL(`/Marti/sync/${segment(hash)}/metadata`, this.api.url);

        const res: RawResponse = typed(await this.api.fetch(url, {
            method: 'GET'
        }, true));

        const body = await res.text();

        return body;
    }

    async download(hash: string): Promise<Readable> {
        const url = new URL(`/Marti/sync/content`, this.api.url);
        url.searchParams.append('hash', hash);

        const res: RawResponse = typed(await this.api.fetch(url, {
            method: 'GET'
        }, true));

        // The raw fetch path skips status validation - without this check a
        // TAK Server error page would be streamed as if it were file content
        if (res.status < 200 || res.status >= 400) {
            const body = await res.text().catch(() => '');
            throw new Err(res.status, null, body || `Status Code: ${res.status}`);
        }

        return typed(res.body);
    }

    // oxlint-disable-next-line typescript/no-explicit-any
    async adminDelete(hash: string): Promise<any> {
        const url = new URL(`/Marti/api/files/${segment(hash)}`, this.api.url);

        return this.api.fetch(url, {
            method: 'DELETE',
        });
    }

    // oxlint-disable-next-line typescript/no-explicit-any
    async delete(hash: string): Promise<any> {
        // TAK Server denies DELETE on /Marti/sync/delete with a 403
        const url = new URL(`/Marti/api/files/${segment(hash)}`, this.api.url);

        return this.api.fetch(url, {
            method: 'DELETE',
        });
    }

    /**
     * Update a Package that should appear in the Public Data Packages List
     *
     * Returns the raw response body rather than a Content Object
     */
    async uploadPackage(opts: {
        name: string;
        creatorUid: string;
        hash: string;
        keywords?: string[];
        mimetype?: string;
        groups?: string[];
    }, body: Readable | Buffer | Blob): Promise<string> {
        const url = new URL(`/Marti/sync/missionupload`, this.api.url);
        url.searchParams.append('filename', opts.name)
        url.searchParams.append('creatorUid', opts.creatorUid)
        url.searchParams.append('hash', opts.hash)

        if (opts.mimetype) {
            url.searchParams.append('mimetype', opts.mimetype)
        }

        // Needs this keywordt to appear in public list
        url.searchParams.append('keyword', 'missionpackage');

        if (opts.keywords) {
            for (const keyword of opts.keywords) {
                if (keyword.toLowerCase() === 'missionpackage') continue;
                url.searchParams.append('keyword', keyword);
            }
        }

        if (opts.groups) {
            for (const group of opts.groups) {
                // This is intentionally case sensitive due to an apparent bug in TAK server
                url.searchParams.append('Groups', group);
            }
        }

        const contentType = opts.mimetype || mime.getType(opts.name) || undefined;
        const file = await toBlob(body, contentType);

        try {
            const form = new FormData()
            form.append('assetfile', file.blob, opts.name);

            const res: string = typed(await this.api.fetch(url, {
                method: 'POST',
                body: form
            }));

            return res;
        } finally {
            await file.cleanup();
        }
    }

    /**
     * Update a Package that will not appear in the Public Data Packages List
     * used primarily for sharing files between TAK clients
     */
    async upload(opts: {
        name: string;
        contentLength: number;
        contentType?: string;
        keywords: string[];
        creatorUid: string;
        /** UID of the file resource itself - TAK Server assigns a random UUID if omitted */
        uid?: string;
        latitude?: string;
        longitude?: string;
        altitude?: string;
    }, body: Readable | Buffer): Promise<Static<typeof Content>> {
        const url = new URL(`/Marti/sync/upload`, this.api.url);
        url.searchParams.append('name', opts.name)
        url.searchParams.append('keywords', opts.keywords.join(','))
        url.searchParams.append('creatorUid', opts.creatorUid)
        if (opts.uid) url.searchParams.append('uid', opts.uid);
        if (opts.altitude) url.searchParams.append('altitude', opts.altitude);
        if (opts.longitude) url.searchParams.append('longitude', opts.longitude);
        if (opts.latitude) url.searchParams.append('latitude', opts.latitude);

        if (body instanceof Buffer) {
            body = Readable.from(body);
        }

        const res: unknown = await this.api.fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': opts.contentType || mime.getType(opts.name) || 'application/octet-stream',
                'Content-Length': opts.contentLength
            },
            body
        });

        return typed(typeof res === 'string' ? JSON.parse(res) : res);
    }

    // oxlint-disable-next-line typescript/no-explicit-any
    async count(query: { mission?: string; missionPackage?: boolean } = {}): Promise<any> {
        const url = new URL('/Marti/api/files/metadata/count', this.api.url);

        for (const [key, value] of Object.entries(query)) {
            if (value !== undefined) url.searchParams.append(key, String(value));
        }

        return this.api.fetch(url, {
            method: 'GET'
        });
    }

    async update(hash: string, opts: {
        keywords?: string[];
        expiration?: number;
    }): Promise<void> {
        if (opts.keywords !== undefined) {
            const url = new URL(`/Marti/api/sync/metadata/${segment(hash)}/keywords`, this.api.url);

            await this.api.fetch(url, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: opts.keywords
            });
        }

        if (opts.expiration !== undefined) {
            const url = new URL(`/Marti/api/sync/metadata/${segment(hash)}/expiration`, this.api.url);
            url.searchParams.append('expiration', String(opts.expiration));

            await this.api.fetch(url, {
                method: 'PUT',
            });
        }
    }

    async config(): Promise<Static<typeof Config>> {
        const get = (path: string) => this.api.fetch(new URL(path, this.api.url), {
            method: 'GET'
        });

        let res: unknown;
        try {
            res = await get('/Marti/api/files/config');
        } catch (err) {
            if (!(err instanceof Err)) throw err;

            // Older releases serve it here: 5.9-RELEASE-24 answers 404 above, 5.8-RELEASE105 answers 400
            try {
                res = await get('/files/api/config');
            } catch (legacy) {
                throw err.status === 404 ? legacy : err;
            }
        }

        return typed(res);
    }
}

async function toBlob(body: Readable | Buffer | Blob, type?: string): Promise<{
    blob: Blob;
    cleanup: () => Promise<void>;
}> {
    if (body instanceof Blob) {
        return {
            blob: type && body.type !== type ? body.slice(0, body.size, type) : body,
            cleanup: async () => {}
        };
    }

    if (body instanceof Buffer) {
        return {
            blob: new Blob([typed<Uint8Array<ArrayBuffer>>(body)], type ? { type } : {}),
            cleanup: async () => {}
        };
    }

    const dir = await fsp.mkdtemp(nodePath.join(os.tmpdir(), 'node-tak-'));
    const cleanup = async () => {
        await fsp.rm(dir, { recursive: true, force: true });
    };

    try {
        const file = nodePath.join(dir, 'upload');
        await pipeline(body, fs.createWriteStream(file, { flags: 'wx', mode: 0o600 }));

        return {
            blob: await fs.openAsBlob(file, type ? { type } : {}),
            cleanup
        };
    } catch (err) {
        await cleanup();
        throw err;
    }
}
