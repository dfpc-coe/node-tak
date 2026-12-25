export const DEFAULT_MAX_EVENT_SIZE = 64 * 1024 * 1024;

const OPEN = '<event';
const CLOSE = '</event>';

export function eventStart(str: string, offset = 0): number {
    let start = str.indexOf(OPEN, offset);

    // Match <event .../> or <event> but not <events>
    while (start !== -1 && str[start + OPEN.length] !== ' ' && str[start + OPEN.length] !== '>') {
        start = str.indexOf(OPEN, start + OPEN.length);
    }

    return start;
}

export function nextEvent(str: string, offset = 0): null | { event: string; end: number } {
    const start = eventStart(str, offset);
    if (start === -1) return null;

    const close = str.indexOf(CLOSE, start);
    if (close === -1) return null;

    const end = close + CLOSE.length;

    return { event: str.slice(start, end), end };
}

/**
 * Splits a stream of text into complete `<event>` elements, holding at most
 * `maxEventSize` characters of an event that has not yet been closed
 */
export class CoTFramer {
    maxEventSize: number;

    private buff = '';
    private parts: string[] = [];
    private size = 0;
    private tail = '';

    constructor(maxEventSize = DEFAULT_MAX_EVENT_SIZE) {
        this.maxEventSize = maxEventSize;
    }

    get pending(): number {
        return this.size + this.buff.length;
    }

    push(chunk: string): string[] {
        if (this.parts.length > 0) {
            const probe = this.tail + chunk;

            this.parts.push(chunk);
            this.size += chunk.length;

            if (!probe.includes(CLOSE)) {
                this.tail = probe.slice(1 - CLOSE.length);
                this.limit();
                return [];
            }

            this.buff = this.parts.join('');
            this.reset();
        } else {
            this.buff += chunk;
        }

        const events: string[] = [];

        let offset = 0;
        for (
            let result = nextEvent(this.buff, offset);
            result;
            result = nextEvent(this.buff, offset)
        ) {
            offset = result.end;
            events.push(result.event);
        }

        const start = eventStart(this.buff, offset);

        if (start === -1) {
            this.buff = this.buff.slice(Math.max(offset, this.buff.length - OPEN.length));
        } else {
            const rest = this.buff.slice(start);
            this.buff = '';
            this.parts = [rest];
            this.size = rest.length;
            this.tail = rest.slice(1 - CLOSE.length);
            this.limit();
        }

        return events;
    }

    private reset(): void {
        this.parts = [];
        this.size = 0;
        this.tail = '';
    }

    private limit(): void {
        if (this.size <= this.maxEventSize) return;

        const size = this.size;
        this.reset();

        throw new Error(`CoT event exceeded ${this.maxEventSize} characters without closing (${size} received)`);
    }
}
