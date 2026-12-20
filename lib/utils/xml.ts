import Err from '@openaddresses/batch-error';
import { xml2js, js2xml } from '@tak-ps/xml-js';
import type { Element } from '@tak-ps/xml-js';
import { typed } from './typed.js';

/**
 * Parse an XML document from TAK Server and return its root element
 *
 * @param xml   - XML Document
 * @param name  - Required name of the root element
 * @param label - Human readable document type used in error messages
 */
export function parseRoot(xml: string, name: string, label: string): Element {
    let root: Element | undefined;

    try {
        const doc = typed<Element>(xml2js(xml, { compact: false }));
        root = children(doc).find((el) => el.name === name);
    } catch (err) {
        throw new Err(502, err instanceof Error ? err : new Error(String(err)), `TAK Server returned an unparsable ${label}`);
    }

    if (!root) throw new Err(502, null, `TAK Server returned a document without a ${name} element instead of the ${label}`);

    return root;
}

export function children(el: Element | undefined, name?: string): Element[] {
    const elements = (el?.elements ?? []).filter((node) => node.type === 'element');
    if (name === undefined) return elements;
    return elements.filter((node) => node.name === name);
}

export function child(el: Element | undefined, name: string): Element | undefined {
    return children(el, name)[0];
}

/** Concatenated text & cdata content of an element */
export function text(el: Element | undefined): string | undefined {
    if (!el) return undefined;

    let out = '';
    for (const node of el.elements ?? []) {
        if (node.type === 'text' && node.text !== undefined) out += String(node.text);
        else if (node.type === 'cdata' && node.cdata !== undefined) out += node.cdata;
    }

    return out;
}

export function element(
    name: string,
    content: Array<Element | undefined> | string | number | boolean = [],
    attributes?: Record<string, string | undefined>
): Element {
    const el: Element = { type: 'element', name };

    if (attributes) el.attributes = attributes;

    if (Array.isArray(content)) {
        el.elements = content.filter((node) => node !== undefined);
    } else {
        el.elements = [{ type: 'text', text: String(content) }];
    }

    return el;
}

export function serialize(root: Element): string {
    return js2xml({
        declaration: { attributes: { version: '1.0', encoding: 'UTF-8', standalone: 'yes' } },
        elements: [ root ]
    }, { compact: false });
}
