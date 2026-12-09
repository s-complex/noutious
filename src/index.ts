import { persistData } from './persist';
import type { Doc, DocNavigationItem, NoutiousConfig, Post, PostsFilterOptions } from './types';
import { processConfig } from './utils/config';
import { filterAndSortEntries } from './utils/sort';
import type { EntryComparator } from './utils/sort';
import { queryBlogData, queryDocsData } from './data';
import { NotFoundError } from './errors';
import { collectNavigationKeys, createSurroundings } from './query';

export { NotFoundError } from './errors';

interface BlogData {
	queryPosts: (options?: PostsFilterOptions) => Promise<Record<string, Post>>;
	queryCategories: () => Promise<string[]>;
	queryTags: () => Promise<string[]>;
	queryPost: (key: string, options?: PostsFilterOptions) => Promise<Post>;
}

interface DocsData {
	queryPages: () => Promise<Record<string, Doc>>;
	queryPage: (key: string) => Promise<Doc>;
	queryNavigation: () => Promise<DocNavigationItem[]>;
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

function createBlogData(config: NoutiousConfig) {
	async function queryPosts(options: PostsFilterOptions = {}) {
		const posts = (await queryBlogData(config, 'posts')) as Record<string, Post>;
		const { sort, includes = {} } = options;

		const sorter = sort?.date ? createDateSorter(sort.date) : undefined;
		const sorted = filterAndSortEntries(Object.entries(posts), includes, sorter);

		const limited =
			options.limit && options.limit > 0 ? sorted.slice(0, options.limit) : sorted;

		return Object.fromEntries(limited);
	}

	async function queryCategories(): Promise<string[]> {
		return (await queryBlogData(config, 'categories')) as string[];
	}

	async function queryTags(): Promise<string[]> {
		return (await queryBlogData(config, 'tags')) as string[];
	}

	async function queryPost(key: string, options: PostsFilterOptions = {}): Promise<Post> {
		const posts = (await queryBlogData(config, 'posts')) as Record<string, Post>;
		const direction = options.sort?.date ?? -1;
		const entries = filterAndSortEntries(
			Object.entries(posts),
			{},
			createDateSorter(direction)
		);
		const index = entries.findIndex(([entryKey]) => entryKey === key);

		if (index === -1) {
			throw new NotFoundError('blog', key, config.baseDir);
		}

		const orderedKeys = entries.map(([entryKey]) => entryKey);

		return {
			...entries[index][1],
			surroundings: createSurroundings(orderedKeys, key, posts, {
				reverse: direction === -1,
			}),
		};
	}

	return { queryPosts, queryCategories, queryTags, queryPost };
}

function createDocsData(config: NoutiousConfig) {
	function queryPages(): Promise<Record<string, Doc>> {
		return queryDocsData(config, 'pages') as Promise<Record<string, Doc>>;
	}

	async function queryPage(key: string): Promise<Doc> {
		const pages = await queryPages();
		const page = pages[key];

		if (!page) {
			throw new NotFoundError('docs', key, config.baseDir);
		}

		const navigation = await queryNavigation();
		const orderedKeys = collectNavigationKeys(navigation, pages);

		return { ...page, surroundings: createSurroundings(orderedKeys, key, pages) };
	}

	function queryNavigation(): Promise<DocNavigationItem[]> {
		return queryDocsData(config, 'navigation') as Promise<DocNavigationItem[]>;
	}

	return { queryPages, queryPage, queryNavigation };
}

export async function createNoutious(
	_config?: Partial<NoutiousConfig>
): Promise<{ blog: BlogData; docs: DocsData }> {
	const config = processConfig(_config);

	if (config.persist) {
		await persistData.write(config);
	}

	return { blog: createBlogData(config), docs: createDocsData(config) };
}
