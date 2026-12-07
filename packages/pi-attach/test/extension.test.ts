import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type {
	BeforeAgentStartEvent,
	BeforeAgentStartEventResult,
	ExtensionAPI,
	ExtensionContext,
	ExtensionHandler,
} from '@earendil-works/pi-coding-agent';
import { afterEach, describe, expect, it } from 'vitest';

import attach from '../src/extension';

type BeforeAgentStartHandler = ExtensionHandler<BeforeAgentStartEvent, BeforeAgentStartEventResult>;

const temporaryDirectories: string[] = [];

afterEach(async () => {
	await Promise.all(temporaryDirectories.splice(0).map((path) => rm(path, { force: true, recursive: true })));
});

describe('attach extension', () => {
	it('expands mentions atomically before the agent starts', async () => {
		const cwd = await mkdtemp(join(tmpdir(), 'pi-attach-extension-test-'));
		temporaryDirectories.push(cwd);
		await writeFile(join(cwd, 'source.txt'), 'attachment content');
		let beforeAgentStart: BeforeAgentStartHandler | undefined;
		attach({
			on(name: 'before_agent_start', handler: BeforeAgentStartHandler) {
				expect(name).toBe('before_agent_start');
				beforeAgentStart = handler;
				return () => undefined;
			},
		} as ExtensionAPI);
		if (!beforeAgentStart) throw new Error('before_agent_start was not registered');

		const context = {
			cwd,
			hasUI: false,
			isProjectTrusted: () => true,
			ui: { notify: () => undefined },
		} satisfies Pick<ExtensionContext, 'cwd' | 'hasUI' | 'isProjectTrusted'> & {
			ui: Pick<ExtensionContext['ui'], 'notify'>;
		};
		const extensionContext = context as unknown as ExtensionContext;
		const base = {
			type: 'before_agent_start',
			systemPrompt: '',
			systemPromptOptions: {} as BeforeAgentStartEvent['systemPromptOptions'],
		} satisfies Pick<BeforeAgentStartEvent, 'type' | 'systemPrompt' | 'systemPromptOptions'>;
		const result = await beforeAgentStart(
			{ ...base, messageType: 'user', prompt: '@source.txt summarize' },
			extensionContext,
		);

		expect(result?.message?.details).toMatchObject([{ path: join(cwd, 'source.txt') }]);
		expect(result?.message?.content).toContain('attachment content');
		const customResult = await beforeAgentStart(
			{
				...base,
				messageType: 'custom',
				message: {
					role: 'custom',
					customType: 'test',
					content: '@source.txt summarize',
					display: true,
					timestamp: 0,
				},
			},
			extensionContext,
		);
		expect(customResult).toBeUndefined();
	});
});
