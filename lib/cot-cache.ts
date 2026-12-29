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

    /** Maximum total characters of XML retained. An event longer than
     *  this is parsed but not cached.
     *  @default 67108864 */
    maxChars?: number;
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
    maxChars: number;
    hits: number;
    misses: number;

    #entries: Map<string, { cot: CoT; expires: number }>;
    #chars: number;
    #timer: NodeJS.Timeout | undefined;

    constructor(opts: CoTCacheOptions = {}) {
        this.ttl = opts.ttl ?? 5000;
        this.max = opts.max ?? 2048;
        this.maxChars = opts.maxChars ?? 64 * 1024 * 1024;
        this.hits = 0;
        this.misses = 0;
        this.#entries = new Map();
        this.#chars = 0;
    }

    get size(): number {
        return this.#entries.size;
    }

    /** Total characters of XML currently retained */
    get chars(): number {
        return this.#chars;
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

        this.#delete(xml);

        if (xml.length <= this.maxChars) {
            this.#entries.set(xml, { cot, expires: now + this.ttl });
            this.#chars += xml.length;
        }

        this.#evict(now);
        this.#schedule();

        return cot;
    }

    clear(): void {
        this.#entries.clear();
        this.#chars = 0;

        if (this.#timer) {
            clearTimeout(this.#timer);
            this.#timer = undefined;
        }
    }

    #delete(xml: string): void {
        if (this.#entries.delete(xml)) this.#chars -= xml.length;
    }

    #evict(now: number): void {
        for (const [key, value] of this.#entries) {
            if (
                this.#entries.size <= this.max
                && this.#chars <= this.maxChars
                && value.expires > now
            ) break;

            this.#delete(key);
        }
    }

    #schedule(): void {
        if (this.#timer || this.#entries.size === 0) return;

        this.#timer = setTimeout(() => {
            this.#timer = undefined;
            this.#evict(Date.now());
            this.#schedule();
        }, Math.max(this.ttl, 1));

        this.#timer.unref();
    }
}
