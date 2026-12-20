import Err from '@openaddresses/batch-error';
import type { Element } from '@tak-ps/xml-js';
import { Type, Static } from '@sinclair/typebox';
import Commands from '../commands.js';
import { MissionSubscriberRole } from './mission.js';
import { typed } from '../utils/typed.js';
import { parseRoot, children, child, text, element, serialize } from '../utils/xml.js';

export enum ExCheckColumnType {
    SHORT_STRING = 'ShortString',
    LONG_STRING = 'LongString',
    INTEGER = 'Integer',
    ACTUAL_TIME = 'ActualTime',
    RELATIVE_TIME = 'RelativeTime',
    LIST = 'List'
}

export enum ExCheckTaskStatus {
    PENDING = 'Pending',
    COMPLETE = 'Complete',
    COMPLETE_LATE = 'Complete (late)',
    LATE = 'Late'
}

export const ExCheckDetails = Type.Object({
    uid: Type.Optional(Type.String({ description: 'TAK Server assigns a UID when omitted on create' })),
    name: Type.Optional(Type.String()),
    description: Type.Optional(Type.String()),
    startTime: Type.Optional(Type.String()),
    templateName: Type.Optional(Type.String()),
    creatorUid: Type.Optional(Type.String()),
    creatorCallsign: Type.Optional(Type.String()),
    missions: Type.Array(Type.String(), { description: 'Names of the Data Syncs the checklist is referenced from' })
});

export const ExCheckColumn = Type.Object({
    columnName: Type.String(),
    columnType: Type.Enum(ExCheckColumnType),
    columnWidth: Type.Integer(),
    columnBgColor: Type.Optional(Type.String()),
    columnTextColor: Type.Optional(Type.String()),
    columnEditable: Type.Boolean(),
    columnItems: Type.Optional(Type.Array(Type.String(), { description: 'Choices of a List column' }))
});

export const ExCheckTask = Type.Object({
    uid: Type.String(),
    number: Type.Integer(),
    lineBreak: Type.Boolean(),
    bgColor: Type.Optional(Type.String()),
    value: Type.Array(Type.String(), { description: 'One value per checklist column' }),
    status: Type.Optional(Type.Enum(ExCheckTaskStatus)),
    customStatus: Type.Optional(Type.String()),
    completeBy: Type.Optional(Type.String()),
    completeDTG: Type.Optional(Type.String()),
    notes: Type.Optional(Type.String()),
    dueRelativeTime: Type.Optional(Type.String()),
    dueDTG: Type.Optional(Type.String()),
    lineBreakText: Type.Optional(Type.String())
});

/** A checklist template or a running checklist - both share one document shape */
export const ExCheckChecklist = Type.Object({
    details: ExCheckDetails,
    columns: Type.Array(ExCheckColumn),
    tasks: Type.Array(ExCheckTask)
});

export const ExCheckOptions = Type.Object({
    clientUid: Type.String({ description: 'UID of the TAK client the change is attributed to' })
});

export const ExCheckTemplateImportOptions = Type.Composite([ExCheckOptions, Type.Object({
    name: Type.String(),
    description: Type.String(),
    callsign: Type.String()
})]);

export const ExCheckStartOptions = Type.Composite([ExCheckOptions, Type.Object({
    name: Type.String(),
    description: Type.String(),
    callsign: Type.String(),
    startTime: Type.String({ description: 'ISO 8601 start of the checklist' }),
    defaultRole: Type.Optional(Type.Enum(MissionSubscriberRole))
})]);

export const ExCheckCreateOptions = Type.Composite([ExCheckOptions, Type.Object({
    defaultRole: Type.Optional(Type.Enum(MissionSubscriberRole))
})]);

export const ExCheckGetOptions = Type.Object({
    clientUid: Type.Optional(Type.String()),
    token: Type.Optional(Type.String({
        description: 'Content hash of a task change - the checklist is returned as it was at that change'
    }))
});

export const ExCheckMissionOptions = Type.Composite([ExCheckOptions, Type.Object({
    password: Type.Optional(Type.String({ description: 'Password of a password protected Data Sync' }))
})]);

type Checklist = Static<typeof ExCheckChecklist>;
type Details = Static<typeof ExCheckDetails>;
type Column = Static<typeof ExCheckColumn>;
type Task = Static<typeof ExCheckTask>;

const DETAIL_STRINGS = ['name', 'uid', 'description', 'startTime', 'templateName', 'creatorUid', 'creatorCallsign'] as const;
const TASK_STRINGS = ['customStatus', 'completeBy', 'completeDTG', 'notes', 'dueRelativeTime', 'dueDTG', 'lineBreakText'] as const;

function bool(el: Element | undefined): boolean {
    return ['true', '1'].includes((text(el) ?? '').trim());
}

function int(el: Element | undefined): number {
    const value = Math.trunc(Number(text(el) ?? ''));
    return Number.isNaN(value) ? 0 : value;
}

function parseDetails(el: Element | undefined): Details {
    const details: Details = {
        missions: children(child(el, 'missions'), 'mission').map((mission) => text(mission) ?? '')
    };

    for (const key of DETAIL_STRINGS) {
        const value = text(child(el, key));
        if (value !== undefined) details[key] = value;
    }

    return details;
}

function parseColumn(el: Element): Column {
    const column: Column = {
        columnName: text(child(el, 'columnName')) ?? '',
        columnType: typed<ExCheckColumnType>(text(child(el, 'columnType')) ?? ExCheckColumnType.SHORT_STRING),
        columnWidth: int(child(el, 'columnWidth')),
        columnEditable: bool(child(el, 'columnEditable'))
    };

    const bg = text(child(el, 'columnBgColor'));
    if (bg !== undefined) column.columnBgColor = bg;

    const color = text(child(el, 'columnTextColor'));
    if (color !== undefined) column.columnTextColor = color;

    const items = children(el, 'columnItems');
    if (items.length > 0) column.columnItems = items.map((item) => text(item) ?? '');

    return column;
}

function parseTask(el: Element): Task {
    const task: Task = {
        uid: text(child(el, 'uid')) ?? '',
        number: int(child(el, 'number')),
        lineBreak: bool(child(el, 'lineBreak')),
        value: children(el, 'value').map((value) => text(value) ?? '')
    };

    const bg = text(child(el, 'bgColor'));
    if (bg !== undefined) task.bgColor = bg;

    const status = text(child(el, 'status'));
    if (status !== undefined) task.status = typed<ExCheckTaskStatus>(status);

    for (const key of TASK_STRINGS) {
        const value = text(child(el, key));
        if (value !== undefined) task[key] = value;
    }

    return task;
}

function parseChecklist(el: Element): Checklist {
    return {
        details: parseDetails(child(el, 'checklistDetails')),
        columns: children(child(el, 'checklistColumns'), 'checklistColumn').map((column) => parseColumn(column)),
        tasks: children(child(el, 'checklistTasks'), 'checklistTask').map((task) => parseTask(task))
    };
}

/**
 * Parse an ExCheck checklist or template XML document
 */
export function parseExCheckChecklist(xml: string): Checklist {
    return parseChecklist(parseRoot(xml, 'checklist', 'ExCheck checklist'));
}

/**
 * Parse an ExCheck task XML document
 */
export function parseExCheckTask(xml: string): Task {
    return parseTask(parseRoot(xml, 'checklistTask', 'ExCheck task'));
}

function optional(name: string, value: string | undefined): Element | undefined {
    return value === undefined ? undefined : element(name, value);
}

function taskElement(task: Task): Element {
    return element('checklistTask', [
        element('lineBreak', task.lineBreak),
        element('bgColor', task.bgColor ?? ''),
        element('number', task.number),
        element('uid', task.uid),
        ...task.value.map((value) => element('value', value)),
        optional('status', task.status),
        optional('customStatus', task.customStatus),
        optional('completeBy', task.completeBy),
        optional('completeDTG', task.completeDTG),
        optional('notes', task.notes),
        optional('dueRelativeTime', task.dueRelativeTime),
        optional('dueDTG', task.dueDTG),
        optional('lineBreakText', task.lineBreakText)
    ]);
}

/**
 * Serialize a checklist or template in the element order TAK Server's schema requires
 */
export function serializeExCheckChecklist(checklist: Checklist): string {
    const { details } = checklist;

    return serialize(element('checklist', [
        element('checklistDetails', [
            ...DETAIL_STRINGS.map((key) => element(key, details[key] ?? '')),
            element('missions', details.missions.map((mission) => element('mission', mission)))
        ]),
        element('checklistColumns', checklist.columns.map((column) => element('checklistColumn', [
            element('columnName', column.columnName),
            element('columnType', column.columnType),
            element('columnWidth', column.columnWidth),
            element('columnBgColor', column.columnBgColor ?? ''),
            element('columnTextColor', column.columnTextColor ?? ''),
            element('columnEditable', column.columnEditable),
            ...(column.columnItems ?? []).map((item) => element('columnItems', item))
        ]))),
        element('checklistTasks', checklist.tasks.map((task) => taskElement(task)))
    ]));
}

export function serializeExCheckTask(task: Task): string {
    return serialize(taskElement(task));
}

/**
 * Manage ExCheck checklist templates and running checklists
 *
 * TAK Server stores each checklist as a mission named after the checklist UID,
 * and filters every call by the groups of the calling credentials
 */
export default class ExCheckCommands extends Commands {
    schema = {}

    async cli(): Promise<object | string> {
        throw new Error('Unsupported Subcommand');
    }

    #url(path: string, query: Record<string, string | undefined>): URL {
        const url = new URL(`/Marti/api/excheck/${path}`, this.api.url);

        for (const [key, value] of Object.entries(query)) {
            if (value !== undefined) url.searchParams.append(key, value);
        }

        return url;
    }

    async #text(url: URL, opts?: { method: string, type?: string, body?: string }): Promise<string> {
        const res: unknown = await this.api.fetch(url, {
            method: opts?.method ?? 'GET',
            headers: opts?.type !== undefined ? { 'Content-Type': opts.type } : {},
            body: opts?.body
        });

        return typeof res === 'string' ? res : JSON.stringify(res);
    }

    /**
     * Create a template, returning its UID
     */
    async templateCreate(
        template: Checklist,
        opts: Static<typeof ExCheckOptions>
    ): Promise<string> {
        const url = this.#url('template', { clientUid: opts.clientUid });

        const uid = await this.#text(url, {
            method: 'POST',
            type: 'application/xml',
            body: serializeExCheckChecklist(template)
        });

        return uid.trim();
    }

    /**
     * Create a template from an ExCheck CSV, returning its UID
     *
     * The first row holds the column names, the second the column formats & every further row is a task
     */
    async templateImport(
        csv: string,
        opts: Static<typeof ExCheckTemplateImportOptions>
    ): Promise<string> {
        const url = this.#url('template', {
            clientUid: opts.clientUid,
            name: opts.name,
            description: opts.description,
            callsign: opts.callsign
        });

        const uid = await this.#text(url, {
            method: 'POST',
            type: 'text/csv',
            body: csv
        });

        return uid.trim();
    }

    async templateGet(
        templateUid: string,
        opts: Static<typeof ExCheckOptions>
    ): Promise<Checklist> {
        const url = this.#url(`template/${encodeURIComponent(templateUid)}`, { clientUid: opts.clientUid });

        const xml = await this.#text(url);

        return parseExCheckChecklist(xml);
    }

    async templateDelete(
        templateUid: string,
        opts: Static<typeof ExCheckOptions>
    ): Promise<void> {
        const url = this.#url(`template/${encodeURIComponent(templateUid)}`, { clientUid: opts.clientUid });

        await this.#text(url, { method: 'DELETE' });
    }

    async templateTaskGet(
        templateUid: string,
        taskUid: string,
        opts: Static<typeof ExCheckOptions>
    ): Promise<Task> {
        const url = this.#url(
            `template/${encodeURIComponent(templateUid)}/task/${encodeURIComponent(taskUid)}`,
            { clientUid: opts.clientUid }
        );

        const xml = await this.#text(url);

        return parseExCheckTask(xml);
    }

    /**
     * Add a task to a template, or replace the task with the same UID
     */
    async templateTaskUpdate(
        templateUid: string,
        task: Task,
        opts: Static<typeof ExCheckOptions>
    ): Promise<void> {
        const url = this.#url(
            `template/${encodeURIComponent(templateUid)}/task/${encodeURIComponent(task.uid)}`,
            { clientUid: opts.clientUid }
        );

        await this.#text(url, {
            method: 'PUT',
            type: 'application/xml',
            body: serializeExCheckTask(task)
        });
    }

    async templateTaskDelete(
        templateUid: string,
        taskUid: string,
        opts: Static<typeof ExCheckOptions>
    ): Promise<void> {
        const url = this.#url(
            `template/${encodeURIComponent(templateUid)}/task/${encodeURIComponent(taskUid)}`,
            { clientUid: opts.clientUid }
        );

        await this.#text(url, { method: 'DELETE' });
    }

    /**
     * Start a checklist from a template - the checklist and each of its tasks get new UIDs
     */
    async start(
        templateUid: string,
        opts: Static<typeof ExCheckStartOptions>
    ): Promise<Checklist> {
        const url = this.#url(`${encodeURIComponent(templateUid)}/start`, {
            clientUid: opts.clientUid,
            callsign: opts.callsign,
            name: opts.name,
            description: opts.description,
            startTime: opts.startTime,
            defaultRole: opts.defaultRole
        });

        const xml = await this.#text(url, { method: 'POST' });

        return parseExCheckChecklist(xml);
    }

    /**
     * Create a checklist without a template, or replace the checklist with the same UID, returning its UID
     */
    async create(
        checklist: Checklist,
        opts: Static<typeof ExCheckCreateOptions>
    ): Promise<string> {
        const url = this.#url('checklist', {
            clientUid: opts.clientUid,
            defaultRole: opts.defaultRole
        });

        const uid = await this.#text(url, {
            method: 'POST',
            type: 'application/xml',
            body: serializeExCheckChecklist(checklist)
        });

        return uid.trim();
    }

    /**
     * List running checklists - only `details` are populated, use `get()` for columns & tasks
     */
    async active(
        opts: Static<typeof ExCheckOptions>
    ): Promise<Array<Checklist>> {
        const url = this.#url('checklist/active', { clientUid: opts.clientUid });

        const xml = await this.#text(url);

        return children(parseRoot(xml, 'checklists', 'ExCheck checklist list'), 'checklist')
            .map((checklist) => parseChecklist(checklist));
    }

    async get(
        checklistUid: string,
        opts: Static<typeof ExCheckGetOptions> = {}
    ): Promise<Checklist> {
        const url = this.#url(`checklist/${encodeURIComponent(checklistUid)}`, {
            clientUid: opts.clientUid,
            token: opts.token
        });

        const xml = await this.#text(url);

        return parseExCheckChecklist(xml);
    }

    /**
     * Stop a checklist, deleting it and its mission
     */
    async stop(
        checklistUid: string,
        opts: Static<typeof ExCheckOptions>
    ): Promise<void> {
        const url = this.#url(`${encodeURIComponent(checklistUid)}/stop`, { clientUid: opts.clientUid });

        await this.#text(url, { method: 'POST' });
    }

    /**
     * Delete a checklist - TAK Server treats this the same as `stop()`
     */
    async delete(
        checklistUid: string,
        opts: Static<typeof ExCheckOptions>
    ): Promise<void> {
        const url = this.#url(`checklist/${encodeURIComponent(checklistUid)}`, { clientUid: opts.clientUid });

        await this.#text(url, { method: 'DELETE' });
    }

    async taskGet(
        checklistUid: string,
        taskUid: string,
        opts: Static<typeof ExCheckOptions>
    ): Promise<Task> {
        const url = this.#url(
            `checklist/${encodeURIComponent(checklistUid)}/task/${encodeURIComponent(taskUid)}`,
            { clientUid: opts.clientUid }
        );

        const xml = await this.#text(url);

        if (xml.trim().length === 0) throw new Err(404, null, 'ExCheck Task Not Found');

        return parseExCheckTask(xml);
    }

    /**
     * Add a task to a checklist, or replace the task with the same UID
     *
     * Subscribers of the Data Syncs referencing the checklist are notified of the change
     */
    async taskUpdate(
        checklistUid: string,
        task: Task,
        opts: Static<typeof ExCheckOptions>
    ): Promise<void> {
        const url = this.#url(
            `checklist/${encodeURIComponent(checklistUid)}/task/${encodeURIComponent(task.uid)}`,
            { clientUid: opts.clientUid }
        );

        await this.#text(url, {
            method: 'PUT',
            type: 'application/xml',
            body: serializeExCheckTask(task)
        });
    }

    async taskDelete(
        checklistUid: string,
        taskUid: string,
        opts: Static<typeof ExCheckOptions>
    ): Promise<void> {
        const url = this.#url(
            `checklist/${encodeURIComponent(checklistUid)}/task/${encodeURIComponent(taskUid)}`,
            { clientUid: opts.clientUid }
        );

        await this.#text(url, { method: 'DELETE' });
    }

    /**
     * Get the HTML progress summary TAK clients show for a checklist
     */
    async status(
        checklistUid: string,
        opts: Static<typeof ExCheckGetOptions> = {}
    ): Promise<string> {
        const url = this.#url(`checklist/${encodeURIComponent(checklistUid)}/status`, {
            clientUid: opts.clientUid,
            token: opts.token
        });

        return this.#text(url);
    }

    /**
     * Reference a checklist from a Data Sync
     */
    async missionAdd(
        checklistUid: string,
        mission: string,
        opts: Static<typeof ExCheckMissionOptions>
    ): Promise<void> {
        const url = this.#url(
            `checklist/${encodeURIComponent(checklistUid)}/mission/${encodeURIComponent(mission)}`,
            { clientUid: opts.clientUid, password: opts.password }
        );

        await this.#text(url, { method: 'PUT' });
    }

    async missionRemove(
        checklistUid: string,
        mission: string,
        opts: Static<typeof ExCheckOptions>
    ): Promise<void> {
        const url = this.#url(
            `checklist/${encodeURIComponent(checklistUid)}/mission/${encodeURIComponent(mission)}`,
            { clientUid: opts.clientUid }
        );

        await this.#text(url, { method: 'DELETE' });
    }
}
