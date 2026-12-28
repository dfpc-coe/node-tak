import crypto from 'node:crypto';
import { promisify } from 'node:util';

const generateKeyPair = promisify(crypto.generateKeyPair);

const OID = {
    organization: [0x55, 0x04, 0x0A],
    organizationUnit: [0x55, 0x04, 0x0B],
    commonName: [0x55, 0x04, 0x03]
};

const SHA256_WITH_RSA = Buffer.from('300d06092a864886f70d01010b0500', 'hex');

function der(tag: number, ...content: Uint8Array[]): Buffer {
    const body = Buffer.concat(content);

    let length: number[];
    if (body.length < 0x80) {
        length = [body.length];
    } else {
        length = [];
        for (let rest = body.length; rest > 0; rest = Math.floor(rest / 256)) length.unshift(rest % 256);
        length.unshift(0x80 | length.length);
    }

    return Buffer.concat([Buffer.from([tag, ...length]), body]);
}

function rdn(oid: number[], value: string): Buffer {
    return der(0x31, der(0x30, der(0x06, Buffer.from(oid)), der(0x0C, Buffer.from(value, 'utf8'))));
}

function pem(label: string, body: Buffer): string {
    const lines = body.toString('base64').match(/.{1,64}/g) ?? [];
    return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----\n`;
}

/**
 * Generate an RSA private key and a PKCS#10 Certificate Signing Request for it, entirely in memory
 */
export async function createCSR(subject: {
    commonName: string;
    organization?: string;
    organizationUnit?: string;
}, opts: {
    bits?: number;
} = {}): Promise<{ csr: string; key: string }> {
    if (!subject.commonName) throw new Error('A Common Name is required to create a CSR');

    const { publicKey, privateKey } = await generateKeyPair('rsa', { modulusLength: opts.bits ?? 2048 });

    const name: Buffer[] = [];
    if (subject.organization) name.push(rdn(OID.organization, subject.organization));
    if (subject.organizationUnit) name.push(rdn(OID.organizationUnit, subject.organizationUnit));
    name.push(rdn(OID.commonName, subject.commonName));

    const info = der(0x30,
        der(0x02, Buffer.from([0x00])),
        der(0x30, ...name),
        publicKey.export({ type: 'spki', format: 'der' }),
        der(0xA0)
    );

    const signature = crypto.sign('sha256', info, privateKey);

    return {
        csr: pem('CERTIFICATE REQUEST', der(0x30, info, SHA256_WITH_RSA, der(0x03, Buffer.from([0x00]), signature))),
        key: privateKey.export({ type: 'pkcs8', format: 'pem' })
    };
}
