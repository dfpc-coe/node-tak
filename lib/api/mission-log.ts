import { Type, Static } from '@sinclair/typebox';
import { TAKItem } from './types.js';
import type { MissionOptions } from './mission.js';
import Commands from '../commands.js';
import { GUIDMatch } from './mission.js';
import { segment } from '../utils/segment.js';
import { typed } from '../utils/typed.js';

export const MissionLog = Type.Object({
    id: Type.String(),
    content: Type.String(),
    creatorUid: Type.String(),
    missionNames: Type.Array(Type.String()),
    servertime: Type.String(),
    dtg: Type.Optional(Type.String()),
    entryUid: Type.Optional(Type.String({
        description: 'CoT UID this log entry references; appears as a clickable link in TAK clients'
    })),
    created: Type.String(),
    contentHashes: Type.Array(Type.String()),
    keywords: Type.Array(Type.String())
});

export const CreateMissionLog = Type.Object({
    dtg: Type.String({
        format: 'date-time',
        default: new Date().toISOString(),
        description: 'Date-time group in ISO 8601 format (e.g., "2024-01-01T12:00:00Z")'
    }),
    entryUid: Type.Optional(Type.String({
        description: 'CoT UID this log entry references; appears as a clickable link in TAK clients'
    })),
    content: Type.String(),
    creatorUid: Type.String(),
    contentHashes: Type.Optional(Type.Array(Type.String())),
    keywords: Type.Optional(Type.Array(Type.String()))
});

export const UpdateMissionLog = Type.Composite([ CreateMissionLog, Type.Object({
    id: Type.String()
})]);

export const TAKItem_MissionLog = TAKItem(MissionLog);

export default class MissionLogCommands extends Commands {
    schema = {}

    async cli(): Promise<object | string> {
        throw new Error('Unsupported Subcommand');
    }

    #headers(opts?: Static<typeof MissionOptions>): object {
        if (opts && opts.token) {
            return {
                MissionAuthorization: `Bearer ${opts.token}`
            }
        }

        return {};
    }

    #isGUID(id: string): boolean {
        return GUIDMatch.test(id)
    }

    /**
     * Delete a log entry on a Mission Sync
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/deleteLogEntry TAK Server Docs}.
     */
    async delete(
        log: string,
        opts?: Static<typeof MissionOptions>
    ): Promise<void> {
        const url = new URL(`/Marti/api/missions/logs/entries/${segment(log)}`, this.api.url);

        await this.api.fetch(url, {
            method: 'DELETE',
            headers: this.#headers(opts),
        });
    }

    /**
     * Get a log entry on a Mission Sync
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/getOneLogEntry TAK Server Docs}.
     */
    async get(
        id: string,
    ): Promise<Static<typeof TAKItem_MissionLog>> {
        const url = new URL(`/Marti/api/missions/logs/entries/${segment(id)}`, this.api.url);

        return typed(await this.api.fetch(url));
    }

    /**
     * Create a log entry on a Mission Sync
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/postLogEntry TAK Server Docs}.
     */
    async create(
        mission: string,
        body: Static<typeof CreateMissionLog>,
        opts?: Static<typeof MissionOptions>
    ): Promise<Static<typeof TAKItem_MissionLog>> {
        const url = new URL(`/Marti/api/missions/logs/entries`, this.api.url);

        if (this.#isGUID(mission)) {
            mission = (await this.api.Mission.get(mission, {}, opts)).name;
        }

        return typed(await this.api.fetch(url, {
            method: 'POST',
            headers: this.#headers(opts),
            body: {
                dtg: body.dtg,
                content: body.content,
                creatorUid: body.creatorUid,
                entryUid: body.entryUid,
                contentHashes: body.contentHashes,
                keywords: body.keywords,
                missionNames: [ mission ],
            }
        }));
    }

    /**
     * Update a log entry on a Mission Sync
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/updateLogEntry TAK Server Docs}.
     */
    async update(
        mission: string,
        body: Static<typeof UpdateMissionLog>,
        opts?: Static<typeof MissionOptions>
    ): Promise<Static<typeof TAKItem_MissionLog>> {
        const url = new URL(`/Marti/api/missions/logs/entries`, this.api.url);

        if (this.#isGUID(mission)) {
            mission = (await this.api.Mission.get(mission, {}, opts)).name;
        }

        return typed(await this.api.fetch(url, {
            method: 'PUT',
            headers: this.#headers(opts),
            body: {
                id: body.id,
                dtg: body.dtg,
                content: body.content,
                entryUid: body.entryUid,
                contentHashes: body.contentHashes,
                creatorUid: body.creatorUid,
                keywords: body.keywords,
                missionNames: [ mission ],
            }
        }));
    }
}
