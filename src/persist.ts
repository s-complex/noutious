import type { Data, MaterializedCollection, NoutiousConfig } from './types';
import pkg from '../package.json';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { consola } from 'consola';
import { join } from 'pathe';

const DATA_SCHEMA_VERSION = 2;
const GENERATOR = `${pkg.name} v${pkg.version}`;

const RETRYABLE_RENAME_ERRORS = new Set(['EPERM', 'EACCES', 'EBUSY']);
const RENAME_MAX_ATTEMPTS = 5;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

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

		const target = join(config.baseDir, 'data.json');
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

		const target = join(config.baseDir, 'data.json');

		let raw: string;

		try {
			raw = await readFile(target, 'utf-8');
		} catch (error) {
			const code = (error as NodeJS.ErrnoException).code;

			if (code !== 'ENOENT') {
				consola.warn(
					`[Noutious] Failed to read cache at "${target}". Rebuilding cache.`,
					error
				);
			}

			return undefined;
		}

		let parsed: unknown;

		try {
			parsed = JSON.parse(raw);
		} catch (error) {
			consola.warn(
				`[Noutious] Invalid JSON in cache at "${target}". Rebuilding cache.`,
				error
			);

			return undefined;
		}

		if (!isData(parsed)) {
			consola.warn(`[Noutious] Invalid cache structure at "${target}". Rebuilding cache.`);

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
