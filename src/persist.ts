import type { Data, MaterializedCollection, NoutiousConfig } from './types';
import { isRecord } from './utils/validation';
import pkg from '../package.json';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { consola } from 'consola';

const DATA_SCHEMA_VERSION = 2;
const GENERATOR = `${pkg.name} v${pkg.version}`;

const RETRYABLE_RENAME_ERRORS = new Set(['EPERM', 'EACCES', 'EBUSY']);
const RENAME_MAX_ATTEMPTS = 5;

function isData(value: unknown): value is Data {
	if (
		!isRecord(value) ||
		!isRecord(value.collections) ||
		typeof value.generator !== 'string' ||
		typeof value.schemaVersion !== 'number' ||
		!Number.isInteger(value.schemaVersion) ||
		value.schemaVersion <= 0 ||
		typeof value.configHash !== 'string'
	) {
		return false;
	}

	return true;
}

function warnCacheRead(message: string, target: string, error?: unknown): void {
	const warning = `[Noutious] ${message} at "${target}". Rebuilding cache.`;

	if (error === undefined) {
		consola.warn(warning);
	} else {
		consola.warn(warning, error);
	}
}

function getConfigHash(config: NoutiousConfig): string {
	const relevant = {
		draft: config.draft,
		excerpt: config.excerpt,
		raw: config.raw,
		timeZone: config.timeZone,
	};

	return createHash('sha256').update(JSON.stringify(relevant)).digest('hex');
}

function delay(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

async function renameWithRetry(source: string, target: string): Promise<void> {
	for (let attempt = 0; ; attempt++) {
		try {
			await rename(source, target);
			return;
		} catch (error) {
			const code = (error as NodeJS.ErrnoException).code;

			if (!RETRYABLE_RENAME_ERRORS.has(code ?? '') || attempt >= RENAME_MAX_ATTEMPTS - 1) {
				throw error;
			}

			await delay(50 * 2 ** attempt);
		}
	}
}

export const persistData = {
	async write(
		config: NoutiousConfig,
		collections: Record<string, MaterializedCollection>
	): Promise<void> {
		if (!config.persist) {
			return;
		}

		const target = `${config.baseDir}/data.json`;
		const temp = `${target}.${process.pid}.${randomUUID()}.tmp`;

		try {
			const result: Data = {
				generator: GENERATOR,
				schemaVersion: DATA_SCHEMA_VERSION,
				configHash: getConfigHash(config),
				collections,
			};

			const serialized = JSON.stringify(result, null, 2);

			await writeFile(temp, serialized);
			await renameWithRetry(temp, target);
		} catch (error) {
			await unlink(temp).catch(() => undefined);

			consola.warn(
				`[Noutious] Failed to write cache at "${target}". Continuing without updating the cache.`,
				error
			);
		}
	},

	async read(config: NoutiousConfig): Promise<Data | undefined> {
		if (!config.persist) {
			return undefined;
		}

		const target = `${config.baseDir}/data.json`;

		let raw: string;

		try {
			raw = await readFile(target, 'utf-8');
		} catch (error) {
			const code = (error as NodeJS.ErrnoException).code;

			if (code !== 'ENOENT') {
				warnCacheRead('Failed to read cache', target, error);
			}

			return undefined;
		}

		let parsed: unknown;

		try {
			parsed = JSON.parse(raw);
		} catch (error) {
			warnCacheRead('Invalid JSON in cache', target, error);

			return undefined;
		}

		if (!isData(parsed)) {
			warnCacheRead('Invalid cache structure in cache', target);

			return undefined;
		}

		if (
			parsed.generator !== GENERATOR ||
			parsed.schemaVersion !== DATA_SCHEMA_VERSION ||
			parsed.configHash !== getConfigHash(config)
		) {
			return undefined;
		}

		return parsed;
	},
};
