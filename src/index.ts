import { persistData } from './persist';
import type {
	CollectionDef,
	Doc,
	DocNavigationItem,
	Entry,
	Noutious,
	NoutiousConfig,
	Post,
	PostsFilterOptions,
	QueryOptions,
} from './types';
import { blog, docs, validateCollections } from './collections';
import { createRuntime, getIndex, getRuntime } from './store';
import type { CollectionRuntime } from './store';
import { processConfig } from './utils/config';
import { createFieldSorter, filterAndSortEntries } from './utils/sort';
import type { EntryComparator } from './utils/sort';
import { NotFoundError } from './errors';
import { collectNavigationKeys, createSurroundings } from './query';
import { resolve } from './data';

export { NotFoundError } from './errors';
export { defineCollection } from './collections';

interface Taxonomies {
	categories: string[];
	tags: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
	return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function parseTaxonomies(value: unknown): Taxonomies {
	if (!isRecord(value) || !isStringArray(value.categories) || !isStringArray(value.tags)) {
		throw new Error('Invalid "taxonomies" index data');
	}

	return { categories: value.categories, tags: value.tags };
}

function isDocNavigationItem(value: unknown): value is DocNavigationItem {
	if (!isRecord(value) || typeof value.title !== 'string') {
		return false;
	}

	if (value.path !== undefined && typeof value.path !== 'string') {
		return false;
	}

	if (value.children !== undefined) {
		if (!Array.isArray(value.children) || !value.children.every(isDocNavigationItem)) {
			return false;
		}
	}

	return true;
}

function parseDocsNavigation(value: unknown): DocNavigationItem[] {
	if (!Array.isArray(value) || !value.every(isDocNavigationItem)) {
		throw new Error('Invalid "navigation" index data');
	}

	return value;
}

function createDateSorter(direction: 1 | -1): EntryComparator<Post> {
	return (a, b) => {
		const aTime = a.date ? new Date(a.date).getTime() : Number.NaN;
		const bTime = b.date ? new Date(b.date).getTime() : Number.NaN;

		if (Number.isNaN(aTime) && Number.isNaN(bTime)) {
			return 0;
		}

		if (Number.isNaN(aTime)) {
			return 1;
		}

		if (Number.isNaN(bTime)) {
			return -1;
		}

		return direction === 1 ? aTime - bTime : bTime - aTime;
	};
}

function createBlogData(config: NoutiousConfig, runtime: CollectionRuntime<Post>) {
	const posts = runtime.data.entries;

	function queryPosts(options: PostsFilterOptions = {}): Promise<Record<string, Post>> {
		const sorter = options.sort?.date ? createDateSorter(options.sort.date) : undefined;
		const filtered = filterAndSortEntries(
			Object.entries(posts),
			options.includes ?? {},
			sorter
		);
		const limited =
			options.limit && options.limit > 0 ? filtered.slice(0, options.limit) : filtered;

		return Promise.resolve(
			Object.fromEntries(limited.map(([key, post]) => [key, { ...post }]))
		);
	}

	async function queryCategories(): Promise<string[]> {
		const taxonomies = parseTaxonomies(await getIndex(runtime, 'taxonomies'));

		return [...taxonomies.categories];
	}

	async function queryTags(): Promise<string[]> {
		const taxonomies = parseTaxonomies(await getIndex(runtime, 'taxonomies'));

		return [...taxonomies.tags];
	}

	function queryPost(
		key: string,
		options: Omit<PostsFilterOptions, 'limit'> = {}
	): Promise<Post> {
		if (!Object.hasOwn(posts, key)) {
			return Promise.reject(new NotFoundError('blog', key, config.baseDir));
		}

		const direction = options.sort?.date ?? -1;
		const filtered = filterAndSortEntries(
			Object.entries(posts),
			options.includes ?? {},
			createDateSorter(direction)
		);

		const target = filtered.find(([entryKey]) => entryKey === key);

		if (!target) {
			return Promise.reject(
				new NotFoundError('blog', key, config.baseDir, 'filter-mismatch')
			);
		}

		const orderedKeys = filtered.map(([entryKey]) => entryKey);

		return Promise.resolve({
			...target[1],
			surroundings: createSurroundings(orderedKeys, key, posts, {
				reverse: direction === -1,
			}),
		});
	}

	return { queryPosts, queryCategories, queryTags, queryPost };
}

function createDocsData(config: NoutiousConfig, runtime: CollectionRuntime<Doc>) {
	const pages = runtime.data.entries;

	function queryPages(): Promise<Record<string, Doc>> {
		return Promise.resolve({ ...pages });
	}

	async function queryPage(key: string): Promise<Doc> {
		const page = Object.prototype.hasOwnProperty.call(pages, key) ? pages[key] : undefined;

		if (!page) {
			throw new NotFoundError('docs', key, config.baseDir);
		}

		const navigation = parseDocsNavigation(await getIndex(runtime, 'navigation'));
		const orderedKeys = collectNavigationKeys(navigation, pages);

		return { ...page, surroundings: createSurroundings(orderedKeys, key, pages) };
	}

	async function queryNavigation(): Promise<DocNavigationItem[]> {
		const navigation = parseDocsNavigation(await getIndex(runtime, 'navigation'));

		return [...navigation];
	}

	return { queryPages, queryPage, queryNavigation };
}

function createApi(config: NoutiousConfig, runtimes: Map<string, CollectionRuntime>): Noutious {
	function query<T extends Entry = Entry>(
		collection: string,
		options: QueryOptions = {}
	): Promise<Record<string, T>> {
		try {
			const runtime = getRuntime<T>(runtimes, collection);
			const sorter = options.sort ? createFieldSorter<T>(options.sort) : undefined;
			const filtered = filterAndSortEntries(
				Object.entries(runtime.data.entries),
				options.where ?? {},
				sorter
			);
			const limited =
				options.limit && options.limit > 0 ? filtered.slice(0, options.limit) : filtered;

			return Promise.resolve(
				Object.fromEntries(limited.map(([key, entry]) => [key, { ...entry }]))
			);
		} catch (error) {
			return Promise.reject(error);
		}
	}

	function queryEntry<T extends Entry = Entry>(collection: string, key: string): Promise<T> {
		try {
			const runtime = getRuntime<T>(runtimes, collection);
			const entry = Object.prototype.hasOwnProperty.call(runtime.data.entries, key)
				? runtime.data.entries[key]
				: undefined;

			if (!entry) {
				return Promise.reject(new NotFoundError(collection, key, config.baseDir));
			}

			return Promise.resolve({ ...entry });
		} catch (error) {
			return Promise.reject(error);
		}
	}

	function index(collection: string, name: string): Promise<unknown> {
		try {
			return getIndex(getRuntime(runtimes, collection), name);
		} catch (error) {
			return Promise.reject(error);
		}
	}

	return {
		blog: createBlogData(config, getRuntime<Post>(runtimes, 'blog')),
		docs: createDocsData(config, getRuntime<Doc>(runtimes, 'docs')),
		query,
		queryEntry,
		index,
	};
}

export async function createNoutious(_config?: Partial<NoutiousConfig>): Promise<Noutious> {
	const config = processConfig(_config);
	const defs: CollectionDef<any>[] = [blog, docs, ...(config.collections ?? [])];

	validateCollections(defs);

	const persisted = config.persist ? await persistData.read(config) : undefined;

	const resolved = await Promise.all(defs.map((def) => resolve(def, config, persisted)));

	const runtimes = new Map<string, CollectionRuntime>();

	defs.forEach((def, index) => {
		const result = resolved[index];

		runtimes.set(def.name, createRuntime(def, config, result.data));
	});

	if (config.persist && !resolved.every((result) => result.cacheHit)) {
		const collections = Object.fromEntries(
			resolved.map((result, index) => [defs[index].name, result.data])
		);

		await persistData.write(config, collections);
	}

	return createApi(config, runtimes);
}
