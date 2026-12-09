import type { CoTOptions } from '@tak-ps/node-cot';
import type CoT from '@tak-ps/node-cot';
import { CoTParser } from '@tak-ps/node-cot';

export type CoTCacheOptions = {
    /** Milliseconds a parsed CoT stays reusable.
     *  @default 5000 */
    ttl?: number;

    /** Maximum number of parsed CoTs retained.
     *  @default 2048 */
    max?: number;
};

/**
 * Parse cache shared between TAK connections that receive the same events,
 * so an event delivered to many connections is only parsed once.
 *
 * Cached CoTs are handed to every connection sharing the cache and must be
 * treated as read-only. Only share a cache between connections using the
 * same `cot` options.
 */
export class CoTCache {
    ttl: number;
    max: number;
    hits: number;
    misses: number;

    #entries: Map<string, { cot: CoT; expires: number }>;

    constructor(opts: CoTCacheOptions = {}) {
        this.ttl = opts.ttl ?? 5000;
        this.max = opts.max ?? 2048;
        this.hits = 0;
        this.misses = 0;
        this.#entries = new Map();
    }

    get size(): number {
        return this.#entries.size;
    }

    parse(xml: string, opts: CoTOptions = {}): CoT {
        const now = Date.now();

        const entry = this.#entries.get(xml);
        if (entry && entry.expires > now) {
            this.hits++;
            return entry.cot;
        }

        this.misses++;

        const cot = CoTParser.from_xml(xml, opts);

        this.#entries.delete(xml);
        this.#entries.set(xml, { cot, expires: now + this.ttl });

        for (const [key, value] of this.#entries) {
            if (this.#entries.size <= this.max && value.expires > now) break;
            this.#entries.delete(key);
        }

        return cot;
    }

    clear(): void {
        this.#entries.clear();
    }
}
