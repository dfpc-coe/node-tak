import { CoTParser } from '@tak-ps/node-cot';
import { Type, Static } from '@sinclair/typebox';
import Err from '@openaddresses/batch-error';
import { Readable } from 'node:stream'
import { TAKItem, TAKList } from './types.js';
import { MissionLog } from './mission-log.js';
import { Feature } from '@tak-ps/node-cot';
import Commands, { CommandOutputFormat, type ParsedArgs } from '../commands.js';
import { typed, type RawResponse } from '../utils/typed.js';

export enum MissionSubscriberRole {
    MISSION_OWNER = 'MISSION_OWNER',
    MISSION_SUBSCRIBER = 'MISSION_SUBSCRIBER',
    MISSION_READONLY_SUBSCRIBER = 'MISSION_READONLY_SUBSCRIBER'
}

// These properties are optional as a REMOVE_CONTENT will
// only have "hash"
export const MissionContent = Type.Object({
    filename: Type.Optional(Type.String()),
    keywords: Type.Optional(Type.Array(Type.String())),
    mimeType: Type.Optional(Type.String()),
    contentType: Type.Optional(Type.String()),
    name: Type.Optional(Type.String()),
    submissionTime: Type.Optional(Type.String()),
    submitter: Type.Optional(Type.String()),
    uid: Type.Optional(Type.String()),
    hash: Type.String(),
    size: Type.Optional(Type.Integer()),
    creatorUid: Type.Optional(Type.String()),
    tool: Type.Optional(Type.String()),
    latitude: Type.Optional(Type.Number()),
    longitude: Type.Optional(Type.Number()),
    altitude: Type.Optional(Type.Number()),
    expiration: Type.Optional(Type.Integer()),
    groups: Type.Optional(Type.Array(Type.String()))
});

export const MissionUidDetails = Type.Object({
    type: Type.String(),
    callsign: Type.Optional(Type.String()),
    title: Type.Optional(Type.String()),
    iconsetPath: Type.Optional(Type.String()),
    color: Type.Optional(Type.String()),
    attachments: Type.Optional(Type.Array(Type.String())),
    name: Type.Optional(Type.String()),
    category: Type.Optional(Type.String()),
    location: Type.Optional(Type.Object({
        lat: Type.Number(),
        lon: Type.Number()
    }))
});

export const MissionMapLayer = Type.Object({
    uid: Type.String(),
    name: Type.String(),
    type: Type.String(),
    url: Type.String(),
    description: Type.Optional(Type.String()),
    creatorUid: Type.Optional(Type.String()),
    createTime: Type.Optional(Type.String()),
    modifiedTime: Type.Optional(Type.String()),
    enabled: Type.Boolean(),
    defaultLayer: Type.Boolean(),
    ignoreErrors: Type.Boolean(),
    invertYCoordinate: Type.Boolean(),
    minZoom: Type.Optional(Type.Integer()),
    maxZoom: Type.Optional(Type.Integer()),
    tileType: Type.Optional(Type.String()),
    serverParts: Type.Optional(Type.String()),
    backgroundColor: Type.Optional(Type.String()),
    tileUpdate: Type.Optional(Type.String()),
    north: Type.Optional(Type.Number()),
    south: Type.Optional(Type.Number()),
    east: Type.Optional(Type.Number()),
    west: Type.Optional(Type.Number()),
    additionalParameters: Type.Optional(Type.String()),
    coordinateSystem: Type.Optional(Type.String()),
    layers: Type.Optional(Type.String()),
    version: Type.Optional(Type.String()),
    opacity: Type.Optional(Type.Integer()),
    path: Type.Optional(Type.String()),
    after: Type.Optional(Type.String())
});

export const MissionChange = Type.Object({
    isFederatedChange: Type.Boolean(),
    type: Type.String(),
    missionName: Type.String(),
    missionGuid: Type.Optional(Type.String()),
    timestamp: Type.String(),
    serverTime: Type.String(),
    creatorUid: Type.Optional(Type.String()),
    contentUid: Type.Optional(Type.String()),
    details: Type.Optional(MissionUidDetails),
    contentResource: Type.Optional(MissionContent)
});

export const MissionRole = Type.Object({
    permissions: Type.Array(Type.String()),
    hibernateLazyInitializer: Type.Optional(Type.Any()),
    type: Type.Enum(MissionSubscriberRole)
})

export const Mission = Type.Object({
    name: Type.String(),
    description: Type.String(),
    chatRoom: Type.Optional(Type.String()),
    baseLayer: Type.Optional(Type.String()),
    bbox: Type.Optional(Type.String()),
    boundingPolygon: Type.Optional(Type.String()),
    path: Type.Optional(Type.String()),
    classification: Type.Optional(Type.String()),
    tool: Type.String(),
    keywords: Type.Array(Type.String()),
    creatorUid: Type.Optional(Type.String()),
    createTime: Type.String(),
    lastEdited: Type.Optional(Type.String()),
    externalData: Type.Array(Type.Unknown()),
    feeds: Type.Array(Type.Unknown()),
    mapLayers: Type.Array(Type.Unknown()),
    ownerRole: Type.Optional(Type.Object({
        permissions: Type.Array(Type.String()),
        type: Type.Enum(MissionSubscriberRole)
    })),
    inviteOnly: Type.Boolean(),
    expiration: Type.Number(),
    guid: Type.String(),
    uids: Type.Array(Type.Unknown()),
    // Only present if ?logs=true
    logs: Type.Optional(Type.Array(MissionLog)),
    contents: Type.Array(Type.Object({
        timestamp: Type.String(),
        creatorUid: Type.Optional(Type.String()),
        data: MissionContent
    })),
    passwordProtected: Type.Boolean(),
    defaultRole: MissionRole,
    // Only present when mission created
    token: Type.Optional(Type.String()),
    // Only present on Mission.get()
    groups: Type.Optional(Type.Union([Type.String(), Type.Array(Type.String())])),
    // Only present on Mission.get()
    missionChanges: Type.Optional(Type.Array(MissionChange))
});

export const MissionSubscriber = Type.Object({
    token: Type.Optional(Type.String()),
    clientUid: Type.String(),
    username: Type.String(),
    createTime: Type.String(),
    role: MissionRole
})

export const MissionOptions = Type.Object({
    token: Type.Optional(Type.String())
});

/**
 * A Mission CoT that could not be parsed or failed validation,
 * with the raw xml-js event included so the caller can extract
 * whatever context (UID, Callsign, etc.) it needs
 */
export const MissionInvalidFeature = Type.Object({
    error: Type.String(),
    feature: Type.Unknown()
});

export const MissionLatestFeats = Type.Object({
    features: Type.Array(Feature.Feature),
    invalid: Type.Array(MissionInvalidFeature)
});

export const AttachContentsInput = Type.Object({
    hashes: Type.Optional(Type.Array(Type.String())),
    uids: Type.Optional(Type.Array(Type.String())),
});

export const DetachContentsInput = Type.Object({
    hash: Type.Optional(Type.String()),
    uid: Type.Optional(Type.String())
});

export const MissionChangesInput = Type.Object({
    secago: Type.Optional(Type.Integer()),
    start: Type.Optional(Type.String()),
    end: Type.Optional(Type.String()),
    squashed: Type.Optional(Type.Boolean())
})

export const SubscribedInput = Type.Object({
    uid: Type.String(),
})

export const UnsubscribeInput = Type.Object({
    uid: Type.String(),
    disconnectOnly: Type.Optional(Type.Boolean())
})

export const SubscriptionInput = Type.Object({
    uid: Type.String(),
});

export const SubscribeInput = Type.Object({
    uid: Type.String(),
    password: Type.Optional(Type.String()),
    secago: Type.Optional(Type.Integer()),
    start: Type.Optional(Type.String()),
    end: Type.Optional(Type.String())
})

export const MissionDeleteInput = Type.Object({
    creatorUid: Type.Optional(Type.String()),
    deepDelete: Type.Optional(Type.Boolean())
})

export const GetInput = Type.Object({
    password: Type.Optional(Type.String()),
    changes: Type.Optional(Type.Boolean()),
    logs: Type.Optional(Type.Boolean()),
    secago: Type.Optional(Type.Integer()),
    start: Type.Optional(Type.String()),
    end: Type.Optional(Type.String())
});

export const SetRoleInput = Type.Object({
    clientUid: Type.String(),
    username: Type.Optional(Type.String()),
    role: Type.Optional(Type.Enum(MissionSubscriberRole))
});

export const RemoveUserInput = Type.Object({
    clientUid: Type.String(),
    username: Type.Optional(Type.String())
});

export const MissionListInput = Type.Object({
    passwordProtected: Type.Optional(Type.Boolean()),
    defaultRole: Type.Optional(Type.Boolean()),
    tool: Type.Optional(Type.String()),

    /**
     * When true, use `GET /Marti/api/pagedmissions` instead of `GET /Marti/api/missions`.
     * Requires the TAK Server connector to have `enableNonAdminUI` (default true).
     *
     * Note: the paged endpoint defaults `passwordProtected` & `defaultRole` to `true`
     * server-side, whereas the unpaged endpoint defaults them to `false`.
     */
    paged: Type.Optional(Type.Boolean()),
    page: Type.Optional(Type.Integer({ minimum: 0, description: 'Zero-indexed page number (default 0) - the unpaged endpoint only applies it alongside `limit`' })),
    sort: Type.Optional(Type.String({ description: 'Mission field to sort by - the unpaged endpoint accepts name, createTime, lastEdited, creatorUid, tool, description & expiration and rejects anything else' })),
    ascending: Type.Optional(Type.Boolean({ description: 'Sort direction (default true)' })),
    nameFilter: Type.Optional(Type.String({ description: 'Filter by mission name' })),

    pagesize: Type.Optional(Type.Integer({ minimum: 1, description: 'Missions per page (default 10) - paged endpoint only' })),
    uidFilter: Type.Optional(Type.String({ description: 'Filter by mission uid - paged endpoint only' })),

    limit: Type.Optional(Type.Integer({ minimum: 1, description: 'Missions per page - unpaged endpoint only, TAK Server >= 5.9' })),
    keyword: Type.Optional(Type.Union([Type.Array(Type.String()), Type.String()], { description: 'Missions with at least one of these keywords - unpaged endpoint only, TAK Server >= 5.9' })),
    group: Type.Optional(Type.Union([Type.Array(Type.String()), Type.String()], { description: 'Missions in at least one of these groups, limited to groups of the caller - unpaged endpoint only, TAK Server >= 5.9' })),
    allGroups: Type.Optional(Type.Boolean({ description: 'Include missions in groups assigned to the caller that are not currently active - unpaged endpoint only, TAK Server >= 5.9' })),

    keywordFilter: Type.Optional(Type.Union([Type.Array(Type.String()), Type.String()], { deprecated: true, description: 'Use `keyword`' })),
    groupFilter: Type.Optional(Type.Union([Type.Array(Type.String()), Type.String()], { deprecated: true, description: 'Use `group`' })),
});

export const MissionCountInput = Type.Object({
    passwordProtected: Type.Optional(Type.Boolean()),
    defaultRole: Type.Optional(Type.Boolean()),
    tool: Type.Optional(Type.String())
});

export const MissionCreateInput = Type.Object({
    name: Type.String(),
    group: Type.Optional(Type.Union([Type.Array(Type.String()), Type.String()])),
    keywords: Type.Optional(Type.Array(Type.String())),
    creatorUid: Type.String(),
    description: Type.Optional(Type.String({ default: '' })),
    chatRoom: Type.Optional(Type.String()),
    baseLayer: Type.Optional(Type.String()),
    bbox: Type.Optional(Type.String()),
    boundingPolygon: Type.Optional(Type.Array(Type.String())),
    path: Type.Optional(Type.String()),
    classification: Type.Optional(Type.String()),
    tool: Type.Optional(Type.String({ default: 'public' })),
    password: Type.Optional(Type.String()),
    defaultRole: Type.Optional(Type.String()),
    expiration: Type.Optional(Type.Integer()),
    inviteOnly: Type.Optional(Type.Boolean({ default: false })),
    allowDupe: Type.Optional(Type.Boolean({ default: false })),
});

export const MissionUpdateInput = Type.Object({
    creatorUid: Type.Optional(Type.String()),
    description: Type.Optional(Type.String()),
    keywords: Type.Optional(Type.Array(Type.String())),
    chatRoom: Type.Optional(Type.String()),
    baseLayer: Type.Optional(Type.String()),
    group: Type.Optional(Type.Union([Type.Array(Type.String()), Type.String()])),
    allowGroupChange: Type.Optional(Type.Boolean()),
    bbox: Type.Optional(Type.String()),
    path: Type.Optional(Type.String()),
    classification: Type.Optional(Type.String()),
    tool: Type.Optional(Type.String()),
    expiration: Type.Optional(Type.Integer()),
    inviteOnly: Type.Optional(Type.Boolean()),
    defaultRole: Type.Optional(Type.Enum(MissionSubscriberRole)),
});

export const GUIDMatch = new RegExp(/^[{]?[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}[}]?$/);

export const TAKList_Mission = TAKList(Mission);
export const TAKItem_Mission = TAKItem(Mission);
export const TAKList_MissionInvites = TAKList(Type.String());
export const TAKList_MissionChange = TAKList(MissionChange);
export const TAKList_MissionSubscriber = TAKList(MissionSubscriber);
export const TAKItem_MissionSubscriber = TAKItem(MissionSubscriber);

/**
 * @class
 */
export default class MissionCommands extends Commands {
    schema = {
        list: {
            description: 'List Missions',
            params: Type.Object({}),
            query: Type.Object({}),
            formats: [ CommandOutputFormat.JSON ]
        },
    }

    async cli(args: ParsedArgs): Promise<object | string> {
        if (args._[3] === 'list') {
            const list = await this.list({});

            if (args.format === 'json') return list;

            return list.data.map((mission) => {
                return `${mission.name} (${mission.guid}) - ${mission.description}`;
            }).join('\n');
        }

        throw new Error('Unsupported Subcommand');
    }

    #isGUID(id: string): boolean {
        return GUIDMatch.test(id)
    }

    #encodeName(name: string): string {
        return encodeURIComponent(name.trim())
    }

    /*
     * The Mission type is currently cast from an unknown to a Mission
     * from the fetch call from the server. There are a few standardizations
     * we make for better usability.
     */
    #stdMission(mission: Static<typeof Mission>): Static<typeof Mission> {
        mission.description ??= '';

        // TAK Server omits defaultRole when none was set & treats the mission as MISSION_SUBSCRIBER
        mission.defaultRole ??= {
            type: MissionSubscriberRole.MISSION_SUBSCRIBER,
            permissions: ['MISSION_READ', 'MISSION_WRITE']
        };

        return mission;
    }

    #headers(opts?: Static<typeof MissionOptions>): object {
        if (opts && opts.token) {
            return {
                MissionAuthorization: `Bearer ${opts.token}`
            }
        }

        return {};
    }

    /**
     * Return Zip archive of Mission Sync
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/getMissionArchive_1 TAK Server Docs}.
     */
    async getArchive(
        name: string,
        opts?: Static<typeof MissionOptions>
    ): Promise<Readable> {
        if (this.#isGUID(name)) name = (await this.getGuid(name, {}, opts)).name;

        const url = new URL(`/Marti/api/missions/${this.#encodeName(name)}/archive`, this.api.url);

        const res: RawResponse = typed(await this.api.fetch(url, {
            method: 'GET',
            headers: this.#headers(opts),
        }, true));

        if (res.status < 200 || res.status >= 400) {
            const body = await res.text().catch(() => '');
            throw new Err(res.status, null, body || `Status Code: ${res.status}`);
        }

        return typed(res.body);
    }

    /**
     * Return Mission Sync changes in a given time range
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/getMissionChanges TAK Server Docs}.
     */
    async changes(
        name: string,
        query: Static<typeof MissionChangesInput>,
        opts?: Static<typeof MissionOptions>
    ): Promise<Static<typeof TAKList_MissionChange>> {
        const url = this.#isGUID(name)
            ? new URL(`/Marti/api/missions/guid/${encodeURIComponent(name)}/changes`, this.api.url)
            : new URL(`/Marti/api/missions/${this.#encodeName(name)}/changes`, this.api.url);

        let q: keyof Static<typeof MissionChangesInput>;
        for (q in query) {
            if (query[q] !== undefined) {
                url.searchParams.append(q, String(query[q]));
            }
        }

        return typed(await this.api.fetch(url, {
            method: 'GET',
            headers: this.#headers(opts),
        }));
    }

    /**
     * Return all current features in the Data Sync as CoT GeoJSON Features
     *
     * Each CoT in the TAK Server response is parsed & validated individually -
     * those that fail are returned in the `invalid` array so a single poisoned
     * CoT doesn't prevent the valid features from being returned
     */
    async latestFeats(
        name: string,
        opts?: Static<typeof MissionOptions>
    ): Promise<Static<typeof MissionLatestFeats>> {
        const features: Static<typeof Feature.Feature>[] = [];

        const res = CoTParser.from_xml_document(await this.latestCots(name, opts));

        const invalid: Static<typeof MissionInvalidFeature>[] = res.invalid.map((entry) => {
            return {
                error: entry.error,
                feature: entry.event
            };
        });

        for (const cot of res.cots) {
            try {
                features.push(await CoTParser.to_geojson(cot, { extensions: true }));
            } catch (err) {
                invalid.push({
                    error: err instanceof Error ? err.message : String(err),
                    feature: cot.raw.event
                });
            }
        }

        return { features, invalid };
    }

    /**
     * Return all current features in the Data Sync as CoT GeoJSON Features
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/getLatestMissionCotEvents TAK Server Docs}.
     */
    async latestCots(
        name: string,
        opts?: Static<typeof MissionOptions>
    ): Promise<string> {
        const url = this.#isGUID(name)
            ? new URL(`/Marti/api/missions/guid/${encodeURIComponent(name)}/cot`, this.api.url)
            : new URL(`/Marti/api/missions/${this.#encodeName(name)}/cot`, this.api.url);

        return typed(await this.api.fetch(url, {
            method: 'GET',
            headers: this.#headers(opts)
        }));
    }

    /**
     * Return users associated with this mission
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/getMissionContacts TAK Server Docs}.
     */
    async contacts(
        name: string,
        opts?: Static<typeof MissionOptions>
        // oxlint-disable-next-line typescript/no-explicit-any
    ): Promise<any> {
        const url = this.#isGUID(name)
            ? new URL(`/Marti/api/missions/guid/${encodeURIComponent(name)}/contacts`, this.api.url)
            : new URL(`/Marti/api/missions/${this.#encodeName(name)}/contacts`, this.api.url);

        return this.api.fetch(url, {
            method: 'GET',
            headers: this.#headers(opts)
        });
    }

    /**
     * Return children associated with this mission
     *
     * TAK Server responds with a 404 when the mission has no children,
     * which is returned here as an empty list.
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/getChildren TAK Server Docs}.
     */
    async children(
        name: string,
        opts?: Static<typeof MissionOptions>
    ): Promise<Static<typeof TAKList_Mission>> {
        const url = this.#isGUID(name)
            ? new URL(`/Marti/api/missions/guid/${encodeURIComponent(name)}/children`, this.api.url)
            : new URL(`/Marti/api/missions/${this.#encodeName(name)}/children`, this.api.url);

        try {
            const res: Static<typeof TAKList_Mission> = typed(await this.api.fetch(url, {
                method: 'GET',
                headers: this.#headers(opts)
            }));

            res.data = res.data.map((mission) => this.#stdMission(mission));

            return res;
        } catch (err) {
            if (err instanceof Err && err.status === 404 && /Child missions not found/i.test(err.message)) {
                return { version: '3', type: 'Mission', data: [] };
            }

            throw err;
        }
    }

    /**
     * Set the parent mission for a child mission
     *
     * TAK Server only checks MISSION_WRITE on the child, so `opts.token` is the child's token.
     * It does not reject cycles deeper than a mission being its own parent, which is rejected here.
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/setParent TAK Server Docs}.
     */
    async setParent(
        child: string,
        parent: string,
        opts?: Static<typeof MissionOptions>
    ): Promise<void> {
        if (child.trim().toLowerCase() === parent.trim().toLowerCase()) {
            throw new Err(400, null, 'A Mission cannot be its own parent');
        }

        if (this.#isGUID(child) || this.#isGUID(parent)) {
            const childGuid = this.#isGUID(child) ? child : (await this.get(child, {}, opts)).guid;
            const parentGuid = this.#isGUID(parent) ? parent : (await this.get(parent, {})).guid;

            if (childGuid.toLowerCase() === parentGuid.toLowerCase()) {
                throw new Err(400, null, 'A Mission cannot be its own parent');
            }

            const url = new URL(`/Marti/api/missions/guid/${encodeURIComponent(childGuid)}/parent/guid/${encodeURIComponent(parentGuid)}`, this.api.url);

            await this.api.fetch(url, {
                method: 'PUT',
                headers: this.#headers(opts)
            });

            return;
        }

        const url = new URL(`/Marti/api/missions/${this.#encodeName(child)}/parent/${this.#encodeName(parent)}`, this.api.url);

        await this.api.fetch(url, {
            method: 'PUT',
            headers: this.#headers(opts)
        });
    }

    /**
     * Return the parent mission of a child mission, or null when it has none
     *
     * TAK Server only exposes this by name, so a GUID is resolved to a name first.
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/getParent TAK Server Docs}.
     */
    async parent(
        name: string,
        opts?: Static<typeof MissionOptions>
    ): Promise<Static<typeof Mission> | null> {
        const missionName = this.#isGUID(name) ? (await this.get(name, {}, opts)).name : name;

        const url = new URL(`/Marti/api/missions/${this.#encodeName(missionName)}/parent`, this.api.url);

        try {
            const res: Static<typeof TAKItem_Mission> = typed(await this.api.fetch(url, {
                method: 'GET',
                headers: this.#headers(opts)
            }));

            return this.#stdMission(res.data);
        } catch (err) {
            if (err instanceof Err && err.status === 404 && /Parent mission not found/i.test(err.message)) {
                return null;
            }

            throw err;
        }
    }

    /**
     * Clear the parent mission of a child mission
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/clearParent TAK Server Docs}.
     */
    async clearParent(
        child: string,
        opts?: Static<typeof MissionOptions>
    ): Promise<void> {
        const url = this.#isGUID(child)
            ? new URL(`/Marti/api/missions/guid/${encodeURIComponent(child)}/parent`, this.api.url)
            : new URL(`/Marti/api/missions/${this.#encodeName(child)}/parent`, this.api.url);

        await this.api.fetch(url, {
            method: 'DELETE',
            headers: this.#headers(opts)
        });
    }

    /**
     * Set or replace the password on a mission
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/setPassword TAK Server Docs}.
     */
    async setPassword(
        name: string,
        password: string,
        opts?: Static<typeof MissionOptions>,
        creatorUid?: string
    ): Promise<void> {
        if (password.length === 0) throw new Err(400, null, 'Mission Password cannot be empty');

        const url = this.#isGUID(name)
            ? new URL(`/Marti/api/missions/guid/${encodeURIComponent(name)}/password`, this.api.url)
            : new URL(`/Marti/api/missions/${this.#encodeName(name)}/password`, this.api.url);

        url.searchParams.append('password', password);
        if (creatorUid !== undefined) url.searchParams.append('creatorUid', creatorUid);

        await this.api.fetch(url, {
            method: 'PUT',
            headers: this.#headers(opts)
        });
    }

    /**
     * Remove the password from a mission
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/removePassword TAK Server Docs}.
     */
    async removePassword(
        name: string,
        opts?: Static<typeof MissionOptions>,
        creatorUid?: string
    ): Promise<void> {
        const url = this.#isGUID(name)
            ? new URL(`/Marti/api/missions/guid/${encodeURIComponent(name)}/password`, this.api.url)
            : new URL(`/Marti/api/missions/${this.#encodeName(name)}/password`, this.api.url);

        if (creatorUid !== undefined) url.searchParams.append('creatorUid', creatorUid);

        await this.api.fetch(url, {
            method: 'DELETE',
            headers: this.#headers(opts)
        });
    }

    /**
     * Remove a file from the mission
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/removeMissionContent TAK Server Docs}.
     */
    async detachContents(
        name: string,
        body: Static<typeof DetachContentsInput>,
        opts?: Static<typeof MissionOptions>
        // oxlint-disable-next-line typescript/no-explicit-any
    ): Promise<any> {
        const url = this.#isGUID(name)
            ? new URL(`/Marti/api/missions/guid/${encodeURIComponent(name)}/contents`, this.api.url)
            : new URL(`/Marti/api/missions/${this.#encodeName(name)}/contents`, this.api.url);

        if (body.hash) url.searchParams.append('hash', body.hash);
        if (body.uid) url.searchParams.append('uid', body.uid);

        return this.api.fetch(url, {
            method: 'DELETE',
            headers: this.#headers(opts),
        });
    }

    /**
     * Attach a file resource by hash from the TAK Server file manager
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/addMissionContent TAK Server Docs}.
     */
    async attachContents(
        name: string,
        body: Static<typeof AttachContentsInput>,
        opts?: Static<typeof MissionOptions>
        // oxlint-disable-next-line typescript/no-explicit-any
    ): Promise<any> {
        const url = this.#isGUID(name)
            ? new URL(`/Marti/api/missions/guid/${encodeURIComponent(name)}/contents`, this.api.url)
            : new URL(`/Marti/api/missions/${this.#encodeName(name)}/contents`, this.api.url);

        return this.api.fetch(url, {
            method: 'PUT',
            headers: this.#headers(opts),
            body
        });
    }

    /**
     * Upload a Mission Package
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/addMissionPackage TAK Server Docs}.
     */
    async upload(
        name: string,
        creatorUid: string,
        body: Readable,
        opts?: Static<typeof MissionOptions>
        // oxlint-disable-next-line typescript/no-explicit-any
    ): Promise<any> {
        if (this.#isGUID(name)) name = (await this.getGuid(name, {}, opts)).name;

        const url = new URL(`/Marti/api/missions/${this.#encodeName(name)}/contents/missionpackage`, this.api.url);
        url.searchParams.append('creatorUid', creatorUid);

        return this.api.fetch(url, {
            method: 'PUT',
            headers: this.#headers(opts),
            body
        });
    }

    /**
     * Return UIDs associated with any subscribed users
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/getMissionSubscriptions TAK Server Docs}.
     */
    async subscriptions(
        name: string,
        opts?: Static<typeof MissionOptions>
    ): Promise<Static<typeof TAKItem_MissionSubscriber>> {
        const url = this.#isGUID(name)
            ? new URL(`/Marti/api/missions/guid/${encodeURIComponent(name)}/subscriptions`, this.api.url)
            : new URL(`/Marti/api/missions/${this.#encodeName(name)}/subscriptions`, this.api.url);

        return typed(await this.api.fetch(url, {
            method: 'GET',
            headers: this.#headers(opts),
        }));
    }

    /**
     * Return permissions associated with any subscribed users
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/getMissionSubscriptionRoles TAK Server Docs}.
     */
    async subscriptionRoles(
        name: string,
        opts?: Static<typeof MissionOptions>
    ): Promise<Static<typeof TAKList_MissionSubscriber>> {
        const url = this.#isGUID(name)
            ? new URL(`/Marti/api/missions/guid/${encodeURIComponent(name)}/subscriptions/roles`, this.api.url)
            : new URL(`/Marti/api/missions/${this.#encodeName(name)}/subscriptions/roles`, this.api.url);

        return typed(await this.api.fetch(url, {
            method: 'GET',
            headers: this.#headers(opts),
        }));
    }

    /**
     * Set the Role of a given user on a Mission
     *
     * Omitting `role` removes the subscriber instead (see `removeUser`)
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/setMissionRole TAK Server Docs}.
     */
    async setRole(
        name: string,
        query: Static<typeof SetRoleInput>,
        opts?: Static<typeof MissionOptions>
    ): Promise<void> {
        const url = this.#isGUID(name)
            ? new URL(`/Marti/api/missions/guid/${encodeURIComponent(name)}/role`, this.api.url)
            : new URL(`/Marti/api/missions/${this.#encodeName(name)}/role`, this.api.url);

        let q: keyof Static<typeof SetRoleInput>;
        for (q in query) {
            if (query[q] !== undefined) {
                url.searchParams.append(q, String(query[q]));
            }
        }

        await this.api.fetch(url, {
            method: 'PUT',
            headers: this.#headers(opts),
        });
    }

    /**
     * Remove another subscriber from a Mission
     *
     * Uses `PUT .../role` without a `role` parameter, which TAK Server treats as an
     * unsubscribe of the target user; requires `MISSION_SET_ROLE`. The
     * `DELETE .../subscription` endpoint only ever removes the caller's own subscription.
     * When `username` is omitted the subscription is matched by `clientUid` alone.
     */
    async removeUser(
        name: string,
        query: Static<typeof RemoveUserInput>,
        opts?: Static<typeof MissionOptions>
    ): Promise<void> {
        await this.setRole(name, {
            clientUid: query.clientUid,
            username: query.username
        }, opts);
    }

    /**
     * Return Role associated with a given mission if subscribed
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/getMissionRoleFromToken TAK Server Docs}.
     */
    async role(
        name: string,
        opts?: Static<typeof MissionOptions>
    ): Promise<Static<typeof MissionRole>> {
        const url = this.#isGUID(name)
            ? new URL(`/Marti/api/missions/guid/${encodeURIComponent(name)}/role`, this.api.url)
            : new URL(`/Marti/api/missions/${this.#encodeName(name)}/role`, this.api.url);

        const res: { data: Static<typeof MissionRole> } = typed(await this.api.fetch(url, {
            method: 'GET',
            headers: this.#headers(opts),
        }));

        return res.data;
    }

    /**
     * Return subscription associated with a given mission if subscribed
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/getSubscriptionForUser TAK Server Docs}.
     */
    async subscription(
        name: string,
        query: Static<typeof SubscriptionInput>,
        opts?: Static<typeof MissionOptions>
    ): Promise<Static<typeof MissionSubscriber>> {
        const url = this.#isGUID(name)
            ? new URL(`/Marti/api/missions/guid/${encodeURIComponent(name)}/subscription`, this.api.url)
            : new URL(`/Marti/api/missions/${this.#encodeName(name)}/subscription`, this.api.url);

        let q: keyof Static<typeof SubscriptionInput>;
        for (q in query) {
            const value = query[q];
            if (value !== undefined) {
                url.searchParams.append(q, value);
            }
        }

        const res: Static<typeof TAKItem_MissionSubscriber> = typed(await this.api.fetch(url, {
            method: 'GET',
            headers: this.#headers(opts),
        }));

        return res.data;
    }

    /**
     * Subscribe to a mission
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/createMissionSubscription TAK Server Docs}.
     */
    async subscribe(
        name: string,
        query: Static<typeof SubscribeInput>,
        opts?: Static<typeof MissionOptions>
    ): Promise<Static<typeof TAKItem_MissionSubscriber>> {
        const url = this.#isGUID(name)
            ? new URL(`/Marti/api/missions/guid/${encodeURIComponent(name)}/subscription`, this.api.url)
            : new URL(`/Marti/api/missions/${this.#encodeName(name)}/subscription`, this.api.url);

        let q: keyof Static<typeof SubscribeInput>;
        for (q in query) {
            if (query[q] !== undefined) {
                url.searchParams.append(q, String(query[q]));
            }
        }

        return typed(await this.api.fetch(url, {
            method: 'PUT',
            headers: this.#headers(opts),
        }));
    }

    /**
     * Unsubscribe from a mission
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/deleteMissionSubscription TAK Server Docs}.
     */
    async unsubscribe(
        name: string,
        query: Static<typeof UnsubscribeInput>,
        opts?: Static<typeof MissionOptions>
        // oxlint-disable-next-line typescript/no-explicit-any
    ): Promise<any> {
        const url = this.#isGUID(name)
            ? new URL(`/Marti/api/missions/guid/${encodeURIComponent(name)}/subscription`, this.api.url)
            : new URL(`/Marti/api/missions/${this.#encodeName(name)}/subscription`, this.api.url);

        let q: keyof Static<typeof UnsubscribeInput>;
        for (q in query) {
            if (query[q] !== undefined) {
                url.searchParams.append(q, String(query[q]));
            }
        }

        return this.api.fetch(url, {
            method: 'DELETE',
            headers: this.#headers(opts),
        });
    }

    /**
     * List missions in currently active channels
     *
     * The unpaged endpoint (`GET /Marti/api/missions`) supports `limit`, `page`, `sort`, `ascending`,
     * `nameFilter`, `keyword`, `group` & `allGroups` from TAK Server 5.9. Older servers ignore them
     * and return every mission.
     *
     * Pass `paged: true` to use the paged endpoint (`GET /Marti/api/pagedmissions`) which supports
     * `page`, `pagesize`, `sort`, `ascending`, `nameFilter` & `uidFilter`. It cannot filter by
     * keyword or group, so combining those with `paged` is rejected.
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/getAllMissions_1 TAK Server Docs}.
     */
    async list(query: Static<typeof MissionListInput>): Promise<Static<typeof TAKList_Mission>> {
        const { paged, keywordFilter, groupFilter, ...params } = query;

        params.keyword ??= keywordFilter;
        params.group ??= groupFilter;

        if (paged && (params.keyword !== undefined || params.group !== undefined)) {
            throw new Err(400, null, 'The paged Mission list cannot filter by keyword or group');
        }

        const url = paged
            ? new URL('/Marti/api/pagedmissions', this.api.url)
            : new URL('/Marti/api/missions', this.api.url);

        let q: keyof typeof params;
        for (q in params) {
            const value = params[q];

            if (value === undefined) continue;

            if (Array.isArray(value)) {
                for (const v of value) {
                    url.searchParams.append(q, v);
                }
            } else {
                url.searchParams.append(q, String(value));
            }
        }

        const missions: Static<typeof TAKList_Mission> = typed(await this.api.fetch(url, {
            method: 'GET'
        }));

        missions.data = missions.data.map((mission) => this.#stdMission(mission));

        return missions;
    }

    /**
     * Count missions regardless of the groups of the caller
     *
     * Defaults `passwordProtected` & `defaultRole` to `true` server-side, matching the paged list
     */
    async count(query: Static<typeof MissionCountInput> = {}): Promise<number> {
        const url = new URL('/Marti/api/missioncount', this.api.url);

        let q: keyof Static<typeof MissionCountInput>;
        for (q in query) {
            if (query[q] !== undefined) {
                url.searchParams.append(q, String(query[q]));
            }
        }

        const res: { data: number } = typed(await this.api.fetch(url, {
            method: 'GET'
        }));

        return res.data;
    }

    /**
     * Get mission by its GUID
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/getMissionByGuid TAK Server Docs}.
     */
    async getGuid(
        guid: string,
        query: Static<typeof GetInput>,
        opts?: Static<typeof MissionOptions>
    ): Promise<Static<typeof Mission>> {
        const url = new URL(`/Marti/api/missions/guid/${encodeURIComponent(guid)}`, this.api.url);

        let q: keyof Static<typeof GetInput>;
        for (q in query) {
            if (query[q] !== undefined) {
                url.searchParams.append(q, String(query[q]));
            }
        }

        const missions: Static<typeof TAKList_Mission> = typed(await this.api.fetch(url, {
            method: 'GET',
            headers: this.#headers(opts),
        }));

        if (missions.data.length === 0) throw new Err(404, null, `No Mission for GUID: ${guid}`);

        return this.#stdMission(missions.data[0]);
    }

    /**
     * Check if you have access to a given mission
     */
    async access(
        name: string,
        opts?: Static<typeof MissionOptions>
    ): Promise<boolean> {
        try {
            const url = this.#isGUID(name)
                ? new URL(`/Marti/api/missions/guid/${encodeURIComponent(name)}`, this.api.url)
                : new URL(`/Marti/api/missions/${this.#encodeName(name)}`, this.api.url);

            const missions: Static<typeof TAKList_Mission> = typed(await this.api.fetch(url, {
                method: 'GET',
                headers: this.#headers(opts),
            }));

            if (missions.data.length === 0) return false;
            return true;
        } catch (err) {
            console.error(err);
            return false;
        }
    }

    /**
     * Update Mission
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/createMissionAllowDupe TAK Server Docs}.
     */
    async update(
        name: string,
        body: Static<typeof MissionUpdateInput>,
        opts?: Static<typeof MissionOptions>
    ): Promise<Static<typeof Mission>> {
        let mission = await this.get(name, {}, opts);

        const url = new URL(`/Marti/api/missions/${encodeURIComponent(mission.name)}`, this.api.url)

        const bodyParams: Static<typeof MissionUpdateInput> = {
            group: body.group ?? mission.groups,
            creatorUid: body.creatorUid ?? mission.creatorUid,
            description: body.description ?? mission.description,
            chatRoom: body.chatRoom ?? mission.chatRoom,
            baseLayer: body.baseLayer ?? mission.baseLayer,
            bbox: body.bbox ?? mission.bbox,
            path: body.path ?? mission.path,
            classification: body.classification ?? mission.classification,
            tool: body.tool ?? mission.tool,
            expiration: body.expiration ?? mission.expiration,
            inviteOnly: body.inviteOnly ?? mission.inviteOnly,
            defaultRole: body.defaultRole
        };

        // Group changes by non-admin Mission Owners require `allowGroupChange=true`
        // on the request, or TAK Server will respond with 403.
        // See MissionApi.java in takserver-core for the server-side check.
        if (body.group !== undefined && body.allowGroupChange === undefined) {
            body.allowGroupChange = true;
        }

        let q: keyof Static<typeof MissionUpdateInput>;
        for (q in bodyParams) {
            const value = bodyParams[q];

            if (value === undefined) continue;

            if (q === 'group' && Array.isArray(value)) {
                // The TAK Server `group` query parameter is repeatable
                // (eg `?group=a&group=b`).
                for (const g of value) {
                    url.searchParams.append('group', g);
                }
            } else {
                url.searchParams.append(q, String(value));
            }
        }

        if (body.allowGroupChange !== undefined) {
            url.searchParams.append('allowGroupChange', String(body.allowGroupChange));
        }

        url.searchParams.append('allowDupe', 'false');

        const missions: Static<typeof TAKList_Mission> = typed(await this.api.fetch(url, {
            method: 'POST',
            headers: this.#headers(opts),
        }));

        if (missions.data.length === 0) throw new Error('Create Mission didn\'t return a mission or an error');

        mission = missions.data[0];

        if (body.keywords !== undefined) {
            mission = await this.setKeywords(mission.name, body.keywords, opts);
        }

        return this.#stdMission(mission);
    }

    /**
     * Get mission by its Name
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/getMission TAK Server Docs}.
     */
    async get(
        name: string,
        query: Static<typeof GetInput>,
        opts?: Static<typeof MissionOptions>
    ): Promise<Static<typeof Mission>> {
        const url = this.#isGUID(name)
            ? new URL(`/Marti/api/missions/guid/${encodeURIComponent(name)}`, this.api.url)
            : new URL(`/Marti/api/missions/${this.#encodeName(name)}`, this.api.url);

        let q: keyof Static<typeof GetInput>;
        for (q in query) {
            if (query[q] !== undefined) {
                url.searchParams.append(q, String(query[q]));
            }
        }

        const missions: Static<typeof TAKList_Mission> = typed(await this.api.fetch(url, {
            method: 'GET',
            headers: this.#headers(opts),
        }));

        if (missions.data.length === 0) throw new Err(404, null, `No Mission for Name: ${name}`);

        return this.#stdMission(missions.data[0]);
    }

    /**
     * Create a new mission
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/createMission TAK Server Docs}.
     */
    async create(
        body: Static<typeof MissionCreateInput>
    ): Promise<Static<typeof Mission>> {
        body.name = body.name.trim();

        const url = new URL(`/Marti/api/missions/${this.#encodeName(body.name)}`, this.api.url);

        // I want to keep this 1:1 with the TAK Server Source Code
        // eslint-disable-next-line no-useless-escape
        if (!/^[\p{L}\p{N}\w\d\s\.\(\)!=@#$&^*_\-\+\[\]\{\}:,\.\/\|\\]*$/u.test(body.name)) {
            throw new Err(400, null, 'Mission Name contains an invalid Character');
        } else if (body.name.length === 0) {
            throw new Err(400, null, 'Mission Name must have a length > 0');
        } else if (body.name.length > 1024) {
            throw new Err(400, null, 'Mission Name cannot exceed 1024 characters');
        } else if (body.name.includes('/')) {
            throw new Err(400, null, 'Mission Name cannot contain forward slashes');
        }

        body.description ??= '';

        if (Array.isArray(body.group)) body.group = body.group.join(',');

        let q: keyof Static<typeof MissionCreateInput>;
        for (q in body) {
            if (body[q] !== undefined && !['name', 'keywords'].includes(q)) {
                url.searchParams.append(q, String(body[q]));
            }
        }

        const missions: Static<typeof TAKList_Mission> = typed(await this.api.fetch(url, {
            method: 'POST'
        }));

        if (missions.data.length === 0) throw new Error('Create Mission didn\'t return a mission or an error');

        let mission = missions.data[0];

        if (body.keywords !== undefined) {
            const token = mission.token;

            mission = await this.setKeywords(mission.name, body.keywords, { token });

            mission.token = token;
        }

        return this.#stdMission(mission);
    }

    /**
     * Replace the full list of keywords on a Mission.
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/setKeywords TAK Server Docs}.
     */
    async setKeywords(
        name: string,
        keywords: string[],
        opts?: Static<typeof MissionOptions>,
        creatorUid?: string
    ): Promise<Static<typeof Mission>> {
        const url = new URL(`/Marti/api/missions/${this.#encodeName(name)}/keywords`, this.api.url);

        if (creatorUid !== undefined) {
            url.searchParams.append('creatorUid', creatorUid);
        }

        const missions: Static<typeof TAKList_Mission> = typed(await this.api.fetch(url, {
            method: 'PUT',
            headers: this.#headers(opts),
            body: keywords
        }));

        if (missions.data.length === 0) throw new Error('Set Mission Keywords didn\'t return a mission or an error');

        const mission = missions.data[0];

        return this.#stdMission(mission);
    }

    /**
     * Remove a single keyword from a Mission.
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/removeKeyword TAK Server Docs}.
     */
    async deleteKeyword(
        name: string,
        keyword: string,
        opts?: Static<typeof MissionOptions>,
        creatorUid?: string
    ): Promise<Static<typeof Mission>> {
        const url = new URL(`/Marti/api/missions/${this.#encodeName(name)}/keywords/${encodeURIComponent(keyword)}`, this.api.url);

        if (creatorUid !== undefined) {
            url.searchParams.append('creatorUid', creatorUid);
        }

        const missions: Static<typeof TAKList_Mission> = typed(await this.api.fetch(url, {
            method: 'DELETE',
            headers: this.#headers(opts),
        }));

        if (missions.data.length === 0) throw new Error('Delete Mission Keyword didn\'t return a mission or an error');

        const mission = missions.data[0];

        return this.#stdMission(mission);
    }

    /**
     * Delete a mission
     *
     * {@link https://docs.tak.gov/api/takserver/redoc#tag/mission-api/operation/deleteMission TAK Server Docs}.
     */
    async delete(
        name: string,
        query: Static<typeof MissionDeleteInput>,
        opts?: Static<typeof MissionOptions>
        // oxlint-disable-next-line typescript/no-explicit-any
    ): Promise<any> {
        let url: URL;
        if (this.#isGUID(name)) {
            url = new URL('/Marti/api/missions', this.api.url);
            url.searchParams.append('guid', name);
        } else {
            url = new URL(`/Marti/api/missions/${this.#encodeName(name)}`, this.api.url);
        }

        let q: keyof Static<typeof MissionDeleteInput>;
        for (q in query) {
            if (query[q] !== undefined) {
                url.searchParams.append(q, String(query[q]));
            }
        }

        return this.api.fetch(url, {
            method: 'DELETE',
            headers: this.#headers(opts),
        });
    }
}
