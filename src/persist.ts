import type { Data, MaterializedCollection, NoutiousConfig } from './types';
import pkg from '../package.json';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';

const DATA_SCHEMA_VERSION = 1;

function getConfigHash(config: NoutiousConfig): string {
	const relevant = {
		draft: config.draft,
		excerpt: config.excerpt,
		raw: config.raw,
		timeZone: config.timeZone,
	};

	return createHash('sha256').update(JSON.stringify(relevant)).digest('hex');
}

export const persistData = {
	async write(
		config: NoutiousConfig,
		collections: Record<string, MaterializedCollection>
	): Promise<void> {
		const target = `${config.baseDir}/data.json`;
		const temp = `${target}.${process.pid}.${randomUUID()}.tmp`;
		const result: Data = {
			generator: `${pkg.name} v${pkg.version}`,
			schemaVersion: DATA_SCHEMA_VERSION,
			configHash: getConfigHash(config),
			collections,
		};

		try {
			await writeFile(temp, JSON.stringify(result, null, 2));
			await rename(temp, target);
		} catch (error) {
			await unlink(temp).catch(() => undefined);
			throw error;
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
