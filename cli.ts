#!/usr/bin/env tsx

import fs from 'node:fs/promises'
import os from  'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { Static } from '@sinclair/typebox';
import { CoTParser } from '@tak-ps/node-cot'
import TAK, { type CoT } from './index.js';
import { getPemFromP12 } from '@tak-ps/node-p12'
import TAKAPI, { CommandList } from './lib/api.js';
import { APIAuthPassword, APIAuthCertificate } from './lib/auth.js';
import Commands, {
    CommandConfig,
    type ParsedArgs,
} from './lib/commands.js';
import { typed } from './lib/utils/typed.js';
import { writePrivateFile, restrictPrivateFile } from './lib/utils/private-file.js';
import { select, confirm, number, input, password, Separator } from '@inquirer/prompts';

function lookup<T>(record: Record<string, T>, key: string): T | undefined {
    return record[key];
}

const parsed = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    strict: false,
    options: {
        profile: { type: 'string' },
        format: { type: 'string' },
        auth: { type: 'string' },
        type: { type: 'string' },
        output: { type: 'string' },
        name: { type: 'string' },
        force: { type: 'boolean' },
    },
});

const args: ParsedArgs = {
    _: process.argv,
    ...parsed.values,
};

let profile = typeof args.profile === 'string' ? args.profile : undefined;
const format = typeof args.format === 'string' ? args.format : undefined;
const authPath = typeof args.auth === 'string' ? args.auth : undefined;

const configPath = path.resolve(os.homedir(), './.tak.json');
let config: Static<typeof CommandConfig>;

try {
    config = typed<Static<typeof CommandConfig>>(JSON.parse(String(await fs.readFile(configPath))));
    await restrictPrivateFile(configPath);
} catch (err) {
    if (err instanceof Error && err.message.includes('no such file or directory')) {
        const answer = await confirm({
            message: 'No TAK Config file Detected, create one?'
        });

        if (!answer) {
            throw new Error('No config file and not creating one', {
                cause: err
            });
        }

        config = {
            version: 1,
            profiles: {}
        };

        await writePrivateFile(configPath, JSON.stringify(config, null, 4));
    } else {
        throw err;
    }
}

if (!profile && Object.keys(config.profiles ?? {}).length > 0) {
    profile = await select({
        message: 'Choose a profile',
        choices: [
            { name: 'New Profile', value: '' },
            new Separator(),
        ].concat(Object.keys(config.profiles).map((name) => {
                return {
                    name,
                    value: name
                };
            }),
        )
    });

    args.profile = profile;
}

if (!profile) {
    console.error('Create new TAK Server Profile:');

    profile = await input({ message: 'Enter a name for this profile' });
    args.profile = profile;

    const host = await input({ message: 'Server hostname', default: 'ops.example.com' });

    let marti: number | undefined = 8443;
    let webtak: number | undefined = 443;
    let stream: number | undefined = 8089;

    do {
        marti = await number({ message: 'Marti API Port', default:  marti });
    } while (marti === undefined || marti === 0 || Number.isNaN(marti))

    do {
        webtak = await number({ message: 'WebTAK API Port', default: webtak });
    } while (webtak === undefined || webtak === 0 || Number.isNaN(webtak))

    do {
        stream = await number({ message: 'Streaming Port', default: stream });
    } while (stream === undefined || stream === 0 || Number.isNaN(stream))

    config.profiles ??= {};
    config.profiles[profile] = {
        host,
        ports: { webtak, marti, stream }
    };
}

if (!profile) {
    throw new Error('No profile selected');
}

if (!lookup(config.profiles, profile)) {
    throw new Error(`Profile "${profile}" is not defined in config file`);
} else if (!authPath && !config.profiles[profile].auth) {
    const user = await input({ message: 'TAK Username' });
    const pass = await password({ message: 'TAK Password' });

    const api = await TAKAPI.init(
        new URL('https://' + config.profiles[profile].host + ':' + config.profiles[profile].ports.webtak),
        new APIAuthPassword(user, pass)
    );

    const auth = await api.Credentials.generate();
    config.profiles[profile].auth = {
        cert: auth.cert,
        key: auth.key,
        ca: auth.ca[0]
    }
}

let command = args._[2];

if (!command) {
    command = await select({
        message: 'Choose a Command Group',
        choices: [{
            name: 'stream',
            value: 'stream'
        }].concat(Object.keys(CommandList).map((name) => {
            return {
                name,
                value: name
            };
        }))
    });
}

await writePrivateFile(configPath, JSON.stringify(config, null, 4));


let auth = config.profiles[profile].auth;
let p12Password = process.env.TAK_P12_PASSWORD;

if (authPath) {
    p12Password = process.env.TAK_P12_PASSWORD || await password({ message: 'P12 Container Password' });

    const certs = getPemFromP12(authPath, p12Password)

    const cert = certs.pemCertificate
        .split('-----BEGIN CERTIFICATE-----')
        .join('-----BEGIN CERTIFICATE-----\n')
        .split('-----END CERTIFICATE-----')
        .join('\n-----END CERTIFICATE-----');

    const key = certs.pemKey
        .split('-----BEGIN RSA PRIVATE KEY-----')
        .join('-----BEGIN RSA PRIVATE KEY-----\n')
        .split('-----END RSA PRIVATE KEY-----')
        .join('\n-----END RSA PRIVATE KEY-----');

    auth = { cert, key }
}

if (!auth) throw new Error(`No Auth in ${profile} profile`);

if (command === 'stream') {
    const tak = await TAK.connect(
        new URL('ssl://' + config.profiles[profile].host + ':' + config.profiles[profile].ports.stream),
        auth
    );

    tak.on('cot', (cot: CoT) => {
        console.log(JSON.stringify(CoTParser.to_geojson(cot)));
    });
} else {
    if (!config.profiles[profile].auth) {
        throw new Error(`No Auth in ${profile} profile`);
    }

    const tak = new TAKAPI(
        new URL('https://' + config.profiles[profile].host + ':' + config.profiles[profile].ports.marti),
        new APIAuthCertificate(auth.cert, auth.key, { ca: auth.ca })
    );

    const invokeTest = tak[CommandList[command]];
    if (!(invokeTest instanceof Commands)) {
        // oxlint-disable-next-line unicorn/prefer-type-error
        throw new Error(`${command} not found`);
    }

    const invoke = invokeTest as Commands;

    let subcommand: string | undefined = args._[3];

    if (subcommand === 'help') {
        console.log((
            [
                'Command:',
                `    tak ${command} <subcommand>`,
                'SubCommands:',
            ].concat(Object.keys(invoke.schema).map((name) => {
                return `    ${name} - ${invoke.schema[name].description}`
            }))).join('\n')
        )
        
        process.exit(0);
    } else if (!subcommand) {
        subcommand = await select({
            message: 'Choose an action',
            choices: Object.keys(invoke.schema).map((name) => {
                return {
                    name,
                    value: name
                }
            })
        });
    }


    const schema = lookup(invoke.schema, subcommand);

    if (!schema) {
        throw new Error(`Unsupported Subcommand: ${subcommand}`);
    }

    const formats: string[] = schema.formats;

    if (format && !formats.includes(format)) {
        throw new Error(`tak ${command} ${subcommand} does not support --format ${format}. Supported formats are: ${formats.join(",")}`);
    }

    if (command === 'credential' && subcommand === 'export') {
        if (typeof args.type !== 'string') {
            args.type = await select({
                message: 'Choose an export type',
                choices: [
                    { name: 'P12 Container', value: 'p12' },
                    { name: 'PEM Certificate & Key', value: 'pem' }
                ]
            });
        }

        if (args.type === 'p12') {
            args.password = p12Password || await password({ message: 'P12 Container Password' });
        }
    }

    try {
        args._[3] = subcommand;
        const res = await invoke.cli(args);

        if (typeof res === 'string') {
            console.log(res);
        } else {
            console.log(JSON.stringify(res, null, 4));
        }
    } catch (err) {
        console.error(err);
    }
}

