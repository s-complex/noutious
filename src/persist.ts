import type { Data, MaterializedCollection, NoutiousConfig } from './types';
import pkg from '../package.json';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';

const DATA_SCHEMA_VERSION = 2;

const RETRYABLE_RENAME_ERRORS = new Set(['EPERM', 'EACCES', 'EBUSY']);
const RENAME_MAX_ATTEMPTS = 5;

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

		const result: Data = {
			generator: `${pkg.name} v${pkg.version}`,
			schemaVersion: DATA_SCHEMA_VERSION,
			configHash: getConfigHash(config),
			collections,
		};

		const serialized = JSON.stringify(result, null, 2);

		try {
			await writeFile(temp, serialized);
			await renameWithRetry(temp, target);
		} catch (error) {
			await unlink(temp).catch(() => undefined);

			console.warn(
				`[Noutious] Failed to write cache at "${target}". Continuing without updating the cache.`,
				error
			);
		}
	},

	async read(config: NoutiousConfig): Promise<Data | undefined> {
		if (!config.persist) {
			return undefined;
		}

		try {
			const raw = await readFile(`${config.baseDir}/data.json`, 'utf-8');
			const data = JSON.parse(raw) as Data;

			if (
				data.schemaVersion !== DATA_SCHEMA_VERSION ||
				data.configHash !== getConfigHash(config)
			) {
				return undefined;
			}

			return data;
		} catch {
			return undefined;
		}
	},
};
