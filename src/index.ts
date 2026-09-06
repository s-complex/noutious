import { persistData } from './persist';
import type { Doc, DocNavigationItem, NoutiousConfig, Post, PostsFilterOptions, Surroundings } from './types';
import { processConfig } from './utils/config';
import { filterAndSortEntries } from './utils/sort';
import { queryBlogData, queryDocsData } from './data';
import { consola } from 'consola';

interface BlogData {
	queryPosts: (options?: PostsFilterOptions) => Promise<Record<string, Post>>;
	queryCategories: () => Promise<string[]>;
	queryTags: () => Promise<string[]>;
	queryPost: (slug: string, options?: PostsFilterOptions) => Promise<Post>;
}

interface DocsData {
	queryPages: () => Promise<Record<string, Doc>>;
	queryPage: (key: string) => Promise<Doc>;
	queryNavigation: () => Promise<DocNavigationItem[]>;
}

function createBlogData() {
	async function queryPosts(options: PostsFilterOptions = {}) {
		const posts = (await queryBlogData('posts')) as Record<string, Post>;
		const { sort, includes = {} } = options;

		const entries = Object.entries(posts);
		const sorted = filterAndSortEntries(entries, includes, sort);

		const limited =
			options.limit && options.limit > 0 ? sorted.slice(0, options.limit) : sorted;

		return Object.fromEntries(limited);
	}

	async function queryCategories(): Promise<string[]> {
		return (await queryBlogData('categories')) as string[];
	}

	async function queryTags(): Promise<string[]> {
		return (await queryBlogData('tags')) as string[];
	}

	async function queryPost(slug: string, options: PostsFilterOptions = {}): Promise<Post> {
		const posts = (await queryBlogData('posts')) as Record<string, Post>;
		const { sort } = options;

		let entries = Object.entries(posts);

		const sortForSurroundings = sort || { date: -1 };
		entries = filterAndSortEntries(entries, {}, sortForSurroundings);

		const idx = entries.findIndex(([key]) => key === slug);

		if (idx === -1) {
			consola.error(new Error(`Post with slug "${slug}" not found`));
		}

		const post = entries[idx][1];

		const toSurround = (entry?: [string, Post]): Surroundings | undefined =>
			entry ? { slug: entry[0], title: entry[1].title } : undefined;

		const isAscending = sort?.date === 1;

		post.surroundings = {
			prev: toSurround(isAscending ? entries[idx - 1] : entries[idx + 1]),
			next: toSurround(isAscending ? entries[idx + 1] : entries[idx - 1]),
		};

		return post;
	}

	return { queryPosts, queryCategories, queryTags, queryPost };
}

function createDocsData() {
	let pagesPromise: Promise<Record<string, Doc>> | undefined;
    let navigationPromise: Promise<DocNavigationItem[]> | undefined;

	function queryPages() {
        if (!pagesPromise) {
            pagesPromise = queryDocsData('pages') as Promise<Record<string, Doc>>;
        }

        return pagesPromise;
	}

	async function queryPage(key: string) {
        const pages = await queryPages();
        const page = pages[key];

        if (!page) {
            throw new Error(`Doc page "${key}" not found`);
        }

        return page;
	}

	function queryNavigation() {
        if (!navigationPromise) {
            navigationPromise = queryDocsData(
                'navigation'
            ) as Promise<DocNavigationItem[]>;
        }

        return navigationPromise;
	}

	return { queryPages, queryPage, queryNavigation };
}

export async function createNoutious(
	_config?: Partial<NoutiousConfig>
): Promise<{
	blog: BlogData;
	docs: DocsData;
}> {
	const config = processConfig(_config);

	if (config.persist) {
		await persistData.write();
	}

	return { blog: createBlogData(), docs: createDocsData() };
}