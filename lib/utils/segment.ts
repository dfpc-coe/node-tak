import Err from '@openaddresses/batch-error';

/**
 * Encode a caller supplied value as exactly one URL path segment
 */
export function segment(value: string | number): string {
    const str = String(value);

    if (str === '' || str === '.' || str === '..') {
        throw new Err(400, null, 'Invalid path segment');
    }

    return encodeURIComponent(str);
}
