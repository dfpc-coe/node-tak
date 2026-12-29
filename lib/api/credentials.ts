import fs from 'node:fs/promises';
import path from 'node:path';
import { X509Certificate, createPrivateKey } from 'node:crypto';
import forge from 'node-forge';
import { APIAuthCertificate, APIAuthPassword, APIAuthToken } from '../auth.js';
import { Static, Type } from '@sinclair/typebox';
import Commands, { CommandOutputFormat, type ParsedArgs } from '../commands.js';
import { xml2js } from '@tak-ps/xml-js';
import { typed } from '../utils/typed.js';
import { createCSR } from '../utils/csr.js';
import { writePrivateFile } from '../utils/private-file.js';

export const CertificateResponse = Type.Object({
    ca: Type.Array(Type.String()),
    cert: Type.String(),
    key: Type.String()
});

export enum CredentialExportType {
    P12 = 'p12',
    PEM = 'pem'
}

export const CredentialExportResponse = Type.Object({
    type: Type.Enum(CredentialExportType),
    files: Type.Array(Type.String())
});

export type CredentialMaterial = {
    cert: string;
    key: string;
    ca?: string | string[];
};

export type CredentialExportOptions = {
    type: CredentialExportType | `${CredentialExportType}`;
    /** Directory the files are written to, created if missing - defaults to the current directory */
    dir?: string;
    /** File name without an extension - defaults to the Common Name of the certificate */
    name?: string;
    /** Password protecting the P12 container - required when type is p12 */
    password?: string;
    /** Replace files that already exist - defaults to false */
    overwrite?: boolean;
    /** Credentials to export - defaults to the certificate the API is authenticated with */
    auth?: CredentialMaterial;
};

const P12_ITERATIONS = 10000;

export default class CredentialCommands extends Commands {
    schema = {
        config: {
            description: 'Return TLS Config Info',
            params: Type.Object({}),
            query: Type.Object({}),
            formats: [ CommandOutputFormat.JSON ]
        },
        export: {
            description: 'Write the client certificate to disk: --type <p12|pem> [--output <dir>] [--name <name>] [--force]',
            params: Type.Object({}),
            query: Type.Object({}),
            formats: [ CommandOutputFormat.JSON ]
        }
    }

    async cli(args: ParsedArgs): Promise<object | string> {
        if (args._[3] === 'config') {
            return this.config();
        } else if (args._[3] === 'export') {
            if (args.type !== CredentialExportType.P12 && args.type !== CredentialExportType.PEM) {
                throw new Error('--type must be one of: p12, pem');
            }

            return this.export({
                type: args.type,
                dir: typeof args.output === 'string' ? args.output : undefined,
                name: typeof args.name === 'string' ? args.name : undefined,
                password: typeof args.password === 'string' ? args.password : process.env.TAK_P12_PASSWORD,
                overwrite: args.force === true
            });
        }

        throw new Error('Unsupported Subcommand');
    }

    async config(): Promise<string> {
        const url = new URL(`/Marti/api/tls/config`, this.api.url);
        return typed(await this.api.fetch(url, {
            method: 'GET'
        }));
    }

    #material(auth?: CredentialMaterial): { cert: string; key: string; ca: string[] } {
        if (!auth) {
            if (!(this.api.auth instanceof APIAuthCertificate)) {
                // oxlint-disable-next-line unicorn/prefer-type-error
                throw new Error('Must use Certificate Auth or provide the credentials to export');
            }

            auth = this.api.auth;
        }

        let ca: string[] = [];
        if (Array.isArray(auth.ca)) ca = auth.ca;
        else if (auth.ca) ca = [auth.ca];

        return { cert: auth.cert, key: auth.key, ca };
    }

    /**
     * Build a password protected PKCS#12 container holding the client certificate,
     * its private key & any Certificate Authorities
     */
    async p12(opts: {
        password: string;
        auth?: CredentialMaterial;
    }): Promise<Buffer> {
        if (!opts.password) throw new Error('A password is required to create a P12 container');

        const auth = this.#material(opts.auth);

        const key = createPrivateKey(auth.key);
        if (key.asymmetricKeyType !== 'rsa') throw new Error('Only RSA private keys can be written to a P12 container');

        if (!new X509Certificate(auth.cert).checkPrivateKey(key)) {
            throw new Error('The private key does not match the certificate');
        }

        const options: NonNullable<Parameters<typeof forge.pkcs12.toPkcs12Asn1>[3]> & { prfAlgorithm: 'sha256' } = {
            algorithm: 'aes256',
            prfAlgorithm: 'sha256',
            count: P12_ITERATIONS,
            saltSize: 16
        };

        const asn1 = forge.pkcs12.toPkcs12Asn1(
            forge.pki.privateKeyFromPem(key.export({ type: 'pkcs1', format: 'pem' })),
            [auth.cert, ...auth.ca].map((cert) => forge.pki.certificateFromPem(cert)),
            opts.password,
            options
        );

        return Buffer.from(forge.asn1.toDer(asn1).getBytes(), 'binary');
    }

    /**
     * Write the client credentials to disk, readable only by the current user
     *
     * - `p12` writes `<name>.p12`
     * - `pem` writes `<name>.pem` & `<name>.key`, plus `<name>-ca.pem` when a Certificate Authority is known
     */
    async export(opts: CredentialExportOptions): Promise<Static<typeof CredentialExportResponse>> {
        const auth = this.#material(opts.auth);

        let name = opts.name;
        if (!name) {
            const cn = /(?:^|\n)CN=(.+)/.exec(new X509Certificate(auth.cert).subject)?.[1];
            name = (cn ?? 'tak').replaceAll(/[^A-Za-z0-9._@-]/g, '_');
        }

        if (name !== path.basename(name) || name === '.' || name === '..') {
            throw new Error('name must be a file name, not a path');
        }

        const base = path.resolve(opts.dir ?? '.', name);
        const output: Array<[string, string | Buffer]> = [];

        if (opts.type === CredentialExportType.P12) {
            output.push([`${base}.p12`, await this.p12({ password: opts.password ?? '', auth })]);
        } else if (opts.type === CredentialExportType.PEM) {
            output.push(
                [`${base}.pem`, auth.cert.trim() + '\n'],
                [`${base}.key`, auth.key.trim() + '\n']
            );

            if (auth.ca.length > 0) {
                output.push([`${base}-ca.pem`, auth.ca.map((ca) => ca.trim() + '\n').join('')]);
            }
        } else {
            throw new Error('type must be one of: p12, pem');
        }

        const overwrite = opts.overwrite ?? false;

        await fs.mkdir(path.dirname(base), { recursive: true, mode: 0o700 });

        for (const [file, data] of output) {
            try {
                await writePrivateFile(file, data, { overwrite });
            } catch (err) {
                if (err instanceof Error && 'code' in err && err.code === 'EEXIST') {
                    throw new Error(`${file} already exists`, { cause: err });
                }

                throw err;
            }
        }

        return {
            type: typed(opts.type),
            files: output.map(([file]) => file)
        };
    }

    /**
     * @param opts.clientUid - UID TAK Server records against the certificate. With `validateClientUid`
     *                         enabled it must equal the UID of every SA message the certificate sends
     */
    async generate(opts: {
        username?: string
        clientUid?: string
    } = {}): Promise<Static<typeof CertificateResponse>> {
        let username: string;
        const headers: Record<string, string> = {
            Accept: 'application/json'
        };

        if (this.api.auth instanceof APIAuthPassword) {
            username = opts.username || this.api.auth.username;
            headers.Authorization = 'Basic ' + btoa(this.api.auth.username + ":" + this.api.auth.password);
        } else if (this.api.auth instanceof APIAuthToken) {
            // TAK Server derives the enrollment username from the token claims and requires
            // the CSR CN to match it - the caller must supply that username explicitly
            if (!opts.username) throw new Error('Token Auth requires a username for the Certificate CN');
            username = opts.username;
        } else {
            throw new Error('Must use Password or Token Auth');
        }

        const config: {
            'ns2:certificateConfig': {
                nameEntries?: {
                    nameEntry?: Array<{
                        _attributes?: { name?: string; value?: string };
                    }>;
                };
            };
        } = typed(xml2js(await this.config(), { compact: true }));

        let organization: string | undefined;
        let organizationUnit: string | undefined;
        const nameEntries = config['ns2:certificateConfig'].nameEntries;
        if (nameEntries && nameEntries.nameEntry) {
            for (const ne of nameEntries.nameEntry) {
                if (ne._attributes && ne._attributes.name === 'O') organization = ne._attributes.value;
                if (ne._attributes && ne._attributes.name === 'OU') organizationUnit = ne._attributes.value;
            }
        }

        const keys = await createCSR({
            organization,
            organizationUnit,
            commonName: username
        });

        const url = new URL(`/Marti/api/tls/signClient/v2`, this.api.url);
        url.searchParams.append('clientUid', opts.clientUid ?? `${username} (ETL)`);
        url.searchParams.append('version', '3');

        const res: {
            signedCert: string;
            [ca: `ca${number}`]: string | undefined;
        } = typed(await this.api.fetch(url, {
            method: 'POST',
            nocookies: true,
            headers,
            body: keys.csr
        }));

        let cert = '-----BEGIN CERTIFICATE-----\n' + res.signedCert;
        if (!res.signedCert.endsWith('\n')) cert = cert + '\n';
        cert = cert + '-----END CERTIFICATE-----';

        // TAK Server returns one `ca<N>` field for every certificate of its signing chain
        const chain: string[] = [];
        let ca = res.ca0;
        while (ca) {
            chain.push(ca);
            ca = res[`ca${chain.length}`];
        }

        return {
            ca: chain,
            cert,
            key: keys.key
        }
    }
}
