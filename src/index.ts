import { persistData } from './persist';
import type {
	Doc,
	DocNavigationItem,
	MaterializedCollection,
	NoutiousConfig,
	Post,
	PostsFilterOptions,
} from './types';
import { blog, docs } from './collections';
import { resolve } from './data';
import { processConfig } from './utils/config';
import { filterAndSortEntries } from './utils/sort';
import type { EntryComparator } from './utils/sort';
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

function createBlogData(config: NoutiousConfig, data: MaterializedCollection<Post>) {
	const posts = data.entries;
	const taxonomies = data.indexes.taxonomies as { categories: string[]; tags: string[] };

	function queryPosts(options: PostsFilterOptions = {}): Promise<Record<string, Post>> {
		const { sort, includes = {} } = options;

		const sorter = sort?.date ? createDateSorter(sort.date) : undefined;
		const sorted = filterAndSortEntries(Object.entries(posts), includes, sorter);

		const limited =
			options.limit && options.limit > 0 ? sorted.slice(0, options.limit) : sorted;

		return Promise.resolve(
			Object.fromEntries(limited.map(([key, post]) => [key, { ...post }]))
		);
	}

	function queryCategories(): Promise<string[]> {
		return Promise.resolve([...taxonomies.categories]);
	}

	function queryTags(): Promise<string[]> {
		return Promise.resolve([...taxonomies.tags]);
	}

	function queryPost(key: string, options: PostsFilterOptions = {}): Promise<Post> {
		const direction = options.sort?.date ?? -1;
		const entries = filterAndSortEntries(
			Object.entries(posts),
			{},
			createDateSorter(direction)
		);
		const index = entries.findIndex(([entryKey]) => entryKey === key);

		if (index === -1) {
			return Promise.reject(new NotFoundError('blog', key, config.baseDir));
		}

		const orderedKeys = entries.map(([entryKey]) => entryKey);

		return Promise.resolve({
			...entries[index][1],
			surroundings: createSurroundings(orderedKeys, key, posts, {
				reverse: direction === -1,
			}),
		});
	}

	return { queryPosts, queryCategories, queryTags, queryPost };
}

function createDocsData(config: NoutiousConfig, data: MaterializedCollection<Doc>) {
	const pages = data.entries;
	const navigation = data.indexes.navigation as DocNavigationItem[];

	function queryPages(): Promise<Record<string, Doc>> {
		return Promise.resolve({ ...pages });
	}

	function queryPage(key: string): Promise<Doc> {
		const page = pages[key];

		if (!page) {
			return Promise.reject(new NotFoundError('docs', key, config.baseDir));
		}

		const orderedKeys = collectNavigationKeys(navigation, pages);

		return Promise.resolve({
			...page,
			surroundings: createSurroundings(orderedKeys, key, pages),
		});
	}

	function queryNavigation(): Promise<DocNavigationItem[]> {
		return Promise.resolve([...navigation]);
	}

	return { queryPages, queryPage, queryNavigation };
}

export async function createNoutious(
	_config?: Partial<NoutiousConfig>
): Promise<{ blog: BlogData; docs: DocsData }> {
	const config = processConfig(_config);
	const [blogData, docsData] = await Promise.all([resolve(blog, config), resolve(docs, config)]);

	if (config.persist) {
		await persistData.write(config, { blog: blogData, docs: docsData });
	}

	return { blog: createBlogData(config, blogData), docs: createDocsData(config, docsData) };
}
