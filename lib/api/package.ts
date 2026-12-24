import { Type, Static } from '@sinclair/typebox';
import Commands, { CommandOutputFormat, type ParsedArgs } from '../commands.js';
import { typed } from '../utils/typed.js';

export const Package = Type.Object({
    EXPIRATION: Type.String(),
    UID: Type.String(),
    SubmissionDateTime: Type.String(),
    Size: Type.String(),
    PrimaryKey: Type.String(),
    Hash: Type.String(),
    CreatorUid: Type.Optional(Type.Union([Type.Null(), Type.String()])),
    Name: Type.String(),
    MIMEType: Type.Optional(Type.String()),
    SubmissionUser: Type.Optional(Type.String()),
    Keywords: Type.Optional(Type.Array(Type.String())),
    Tool: Type.Optional(Type.String())
});

export const ListInput = Type.Object({
    name: Type.Optional(Type.String()),
    tool: Type.Optional(Type.String()),
    uid: Type.Optional(Type.String()),
    /** Comma separated - Packages with at least one keyword matching one of these regular expressions */
    keywords: Type.Optional(Type.String()),
    mimetype: Type.Optional(Type.String())
});

/**
 * @class
 */
export default class PackageCommands extends Commands {
    schema = {
        list: {
            description: 'List Data Packages',
            params: Type.Object({}),
            query: Type.Object({}),
            formats: [ CommandOutputFormat.JSON ]
        }
    }

    async cli(args: ParsedArgs): Promise<object | string> {
        if (args._[3] === 'list') {
            const list = await this.list({});

            if (args.format === 'json') {
                return list;
            }

            return list.results.map((data) => {
                return data.Name;
            }).join('\n');
        }

        throw new Error('Unsupported Subcommand');
    }

    async list(query: Static<typeof ListInput>): Promise<{
        resultCount: number;
        results: Array<Static<typeof Package>>
    }> {
        const url = new URL(`/Marti/sync/search`, this.api.url);

        let q: keyof Static<typeof ListInput>;
        for (q in query) {
            if (query[q] !== undefined) {
                url.searchParams.append(q, String(query[q]));
            }
        }

        const res: unknown = await this.api.fetch(url, {
            method: 'GET'
        });

        // The TAK Server API doesn't return application/json
        return typed<{
            resultCount: number;
            results: Array<Static<typeof Package>>
        }>(typeof res === 'string' ? JSON.parse(res) : res);
    }
}
