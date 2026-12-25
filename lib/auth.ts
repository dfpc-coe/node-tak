import fetch from './fetch.js';
import { Type } from '@sinclair/typebox';
import crypto from 'node:crypto';
import { Pool } from 'undici';
import type { Dispatcher, RequestInit } from 'undici';
import TAKAPI from './api.js';
import stream2buffer  from './stream.js';
import { encodeMultipartFormData } from './multipart.js';
import { typed } from './utils/typed.js';

type AuthFetchOptions = {
    headers?: Record<string, string | undefined>;
    credentials?: string;
    body?: unknown;
};


/**
 * Store the TAK Client Certificate for a connection
 */
export const TAKAuth = Type.Object({
    cert: Type.String(),
    key: Type.String(),
    passphrase: Type.Optional(Type.String()),
    ca: Type.Optional(Type.String()),
    rejectUnauthorized: Type.Optional(Type.Boolean())
})

export class APIAuth {
    // oxlint-disable-next-line eslint/no-unused-vars
    async init(api: TAKAPI) {

    }

    // oxlint-disable-next-line typescript/no-explicit-any
    async fetch(api: TAKAPI, url: URL, opts: any): Promise<any> {
        return fetch(url, typed<RequestInit>(opts));
    }
}

export class APIAuthPassword extends APIAuth {
    username: string;
    password: string;
    jwt: string;

    constructor(username: string, password: string) {
        super();
        this.username = username;
        this.password = password;
        this.jwt = '';
    }

    async init(api: TAKAPI) {
        const { token } = await api.OAuth.login({
            username: this.username,
            password: this.password
        })

        this.jwt = token;
    }

    // oxlint-disable-next-line typescript/no-explicit-any
    async fetch(api: TAKAPI, url: URL, opts: any): Promise<any> {
        const req = typed<AuthFetchOptions>(opts);

        req.headers ??= {};
        req.credentials = 'include';

        if (!req.headers.Authorization && this.jwt) {
            req.headers.Authorization = `Bearer ${this.jwt}`;
        }

        return fetch(url, typed<RequestInit>(req));
    }
}

export class APIAuthToken extends APIAuth {
    jwt?: string;

    constructor(jwt: string) {
        super();
        this.jwt = jwt;
    }

    // oxlint-disable-next-line typescript/no-explicit-any
    async fetch(api: TAKAPI, url: URL, opts: any): Promise<any> {
        const req = typed<AuthFetchOptions>(opts);

        req.headers ??= {};
        req.credentials = 'include';

        if (!req.headers.Authorization && this.jwt) {
            req.headers.Authorization = `Bearer ${this.jwt}`;
        }

        return fetch(url, typed<RequestInit>(req));
    }
}

export type APIAuthCertificateOptions = {
    /** PEM encoded Certificate Authority used to verify the TAK Server */
    ca?: string;
    /** Verify the TAK Server certificate - defaults to false */
    rejectUnauthorized?: boolean;
};

const POOL_IDLE_MS = 60_000;
const POOL_KEEPALIVE_MS = 30_000;

const pools = new Map<string, { pool: Pool; timer: NodeJS.Timeout }>();

function closePool(id: string): void {
    const entry = pools.get(id);
    if (!entry) return;

    pools.delete(id);
    clearTimeout(entry.timer);
    entry.pool.close().catch(() => {});
}

export class APIAuthCertificate extends APIAuth {
    cert: string;
    key: string;
    ca?: string;
    rejectUnauthorized: boolean;

    /** Close every pooled TAK Server connection once its requests complete */
    static closeAll(): void {
        for (const id of Array.from(pools.keys())) closePool(id);
    }

    /**
     * Connections are shared by every instance with the same server,
     * certificate & verification settings, and closed after a minute unused
     */
    pool(origin: string): Pool {
        const id = crypto.createHash('sha256')
            .update(JSON.stringify([origin, this.cert, this.key, this.ca ?? null, this.rejectUnauthorized]))
            .digest('base64');

        const existing = pools.get(id);
        if (existing) {
            existing.timer.refresh();
            return existing.pool;
        }

        const pool = new Pool(origin, {
            keepAliveMaxTimeout: POOL_KEEPALIVE_MS,
            connect: {
                key: this.key,
                cert: this.cert,
                ca: this.ca,
                rejectUnauthorized: this.rejectUnauthorized,
            }
        });

        const timer = setTimeout(() => { closePool(id); }, POOL_IDLE_MS);
        timer.unref();

        pools.set(id, { pool, timer });

        return pool;
    }

    constructor(cert: string, key: string, opts: APIAuthCertificateOptions = {}) {
        super();
        this.cert = cert;
        this.key = key;
        this.ca = opts.ca;
        this.rejectUnauthorized = opts.rejectUnauthorized ?? false;
    }

    // oxlint-disable-next-line typescript/no-explicit-any
    async fetch(api: TAKAPI, url: URL, opts: any): Promise<any> {
        let req = typed<AuthFetchOptions>(opts);

        const client = this.pool(api.url.origin);

        if (typeof FormData !== 'undefined' && req.body instanceof FormData) {
            const multipart = await encodeMultipartFormData(req.body);
            req = {
                ...req,
                headers: {
                    ...req.headers,
                    ...multipart.headers
                },
                body: multipart.body
            };
        }

        const res = await client.request({
            // undici's Client.request requires a method - default to GET like fetch()
            method: 'GET',
            path: String(url).replace(api.url.origin, ''),
            ...typed<Partial<Dispatcher.RequestOptions>>(req)
        });

        return {
            status: res.statusCode,
            body: res.body,
            // Make this similiar to the fetch standard
            headers: new Map(Object.entries(res.headers)),
            text: async () => {
                return String(await stream2buffer(res.body));
            },
            json: async (): Promise<unknown> => {
                return JSON.parse(String(await stream2buffer(res.body)));
            },
        };
    }
}

