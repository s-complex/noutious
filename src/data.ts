import type {
	CollectionDef,
	Data,
	Entry,
	MaterializedCollection,
	NoutiousConfig,
	SourceStamp,
} from './types';
import { materializeCollection, sourcesMatch } from './utils/transform';
import { isRecord } from './utils/validation';
import { isDeepStrictEqual } from 'node:util';
import { consola } from 'consola';

function isSourceStamp(value: unknown): value is SourceStamp {
	return (
		isRecord(value) &&
		typeof value.path === 'string' &&
		typeof value.mtimeMs === 'number' &&
		Number.isFinite(value.mtimeMs) &&
		typeof value.size === 'number' &&
		Number.isFinite(value.size)
	);
}

function isEntry(value: unknown): value is Entry {
	return (
		isRecord(value) &&
		typeof value.title === 'string' &&
		typeof value.content === 'string' &&
		isRecord(value.frontmatter) &&
		(value.excerpt === undefined || typeof value.excerpt === 'string') &&
		(value.raw === undefined || typeof value.raw === 'string')
	);
}

type CollectionValidation<T extends Entry> =
	| { status: 'valid'; data: MaterializedCollection<T> }
	| { status: 'invalid' | 'stale' };

function validateMaterializedCollection<T extends Entry>(
	value: unknown,
	def: CollectionDef<T>
): CollectionValidation<T> {
	if (!isRecord(value)) {
		return { status: 'invalid' };
	}

	// Collection version changes are expected cache invalidations.
	if (value.version !== def.version) {
		return { status: 'stale' };
	}

	if (
		!isRecord(value.entries) ||
		!isRecord(value.indexes) ||
		!Array.isArray(value.sources) ||
		!value.sources.every(isSourceStamp)
	) {
		return { status: 'invalid' };
	}

	if (!Object.values(value.entries).every(isEntry)) {
		return { status: 'invalid' };
	}

	const lazyIndexes = new Set(def.lazyIndexes ?? []);

	for (const name of Object.keys(def.indexes ?? {})) {
		if (!lazyIndexes.has(name) && !Object.hasOwn(value.indexes, name)) {
			return { status: 'invalid' };
		}
	}

	const validators = def.indexValidators ?? {};

	for (const name of Object.keys(def.indexes ?? {})) {
		if (!Object.hasOwn(value.indexes, name)) {
			if (!lazyIndexes.has(name)) {
				return { status: 'invalid' };
			}

			continue;
		}

		const validator = validators[name];

		if (typeof validator !== 'function') {
			return { status: 'invalid' };
		}

		try {
			if (!validator(value.indexes[name])) {
				return { status: 'invalid' };
			}
		} catch {
			return { status: 'invalid' };
		}
	}

	return { status: 'valid', data: value as unknown as MaterializedCollection<T> };
}

async function indexesMatch<T extends Entry>(
	def: CollectionDef<T>,
	config: NoutiousConfig,
	cached: MaterializedCollection<T>
): Promise<boolean> {
	const lazyIndexes = new Set(def.lazyIndexes ?? []);

	for (const [name, provider] of Object.entries(def.indexes ?? {})) {
		if (lazyIndexes.has(name)) {
			continue;
		}

		const current = await provider(cached.entries, config);

		if (!isDeepStrictEqual(current, cached.indexes[name])) {
			return false;
		}
	}

	return true;
}

export interface ResolvedCollection<T extends Entry = Entry> {
	data: MaterializedCollection<T>;
	cacheHit: boolean;
}

export async function resolve<T extends Entry>(
	def: CollectionDef<T>,
	config: NoutiousConfig,
	persisted: Data | undefined
): Promise<ResolvedCollection<T>> {
	const cached: unknown = persisted?.collections?.[def.name];

	if (cached === undefined) {
		return { data: await materializeCollection(def, config), cacheHit: false };
	}

	const validation = validateMaterializedCollection(cached, def);

	if (validation.status === 'invalid') {
		consola.warn(`[Noutious] Invalid cached collection "${def.name}". Rebuilding cache.`);
	}

	if (
		validation.status === 'valid' &&
		(await sourcesMatch(def, config, validation.data.sources)) &&
		(await indexesMatch(def, config, validation.data))
	) {
		return { data: validation.data, cacheHit: true };
	}

	return { data: await materializeCollection(def, config), cacheHit: false };
}
