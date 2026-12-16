import type {
	CollectionDef,
	Data,
	Entry,
	MaterializedCollection,
	NoutiousConfig,
	SourceStamp,
} from './types';
import { materializeCollection, sourcesMatch } from './utils/transform';

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
	return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isDocNavigationItem(value: unknown): boolean {
	if (!isRecord(value) || typeof value.title !== 'string') {
		return false;
	}

	if (value.path !== undefined && typeof value.path !== 'string') {
		return false;
	}

	if (
		value.children !== undefined &&
		(!Array.isArray(value.children) || !value.children.every(isDocNavigationItem))
	) {
		return false;
	}

	return true;
}

function isBuiltInIndexes(value: Record<string, unknown>, name: string): boolean {
	switch (name) {
		case 'blog': {
			const taxonomies = value.taxonomies;

			return (
				isRecord(taxonomies) &&
				isStringArray(taxonomies.categories) &&
				isStringArray(taxonomies.tags)
			);
		}

		case 'docs':
			return Array.isArray(value.navigation) && value.navigation.every(isDocNavigationItem);

		default:
			return true;
	}
}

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

function isMaterializedCollection<T extends Entry>(
	value: unknown,
	def: CollectionDef<T>
): value is MaterializedCollection<T> {
	if (
		!isRecord(value) ||
		!isRecord(value.entries) ||
		!isRecord(value.indexes) ||
		!Array.isArray(value.sources) ||
		!value.sources.every(isSourceStamp) ||
		value.version !== def.version
	) {
		return false;
	}

	if (!Object.values(value.entries).every(isEntry)) {
		return false;
	}

	const lazyIndexes = new Set(def.lazyIndexes ?? []);

	for (const name of Object.keys(def.indexes ?? {})) {
		if (!lazyIndexes.has(name) && !Object.hasOwn(value.indexes, name)) {
			return false;
		}
	}

	if (!isBuiltInIndexes(value.indexes, def.name)) {
		return false;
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

	if (
		isMaterializedCollection(cached, def) &&
		(await sourcesMatch(def, config, cached.sources))
	) {
		return { data: cached, cacheHit: true };
	}

	return { data: await materializeCollection(def, config), cacheHit: false };
}
