import type {
	CollectionDef,
	Doc,
	DocNavigationItem,
	Entry,
	MaterializedCollection,
	Post,
} from './types';
import { blog, docs } from './collections';
import { materializeCollection } from './utils/transform';
import { processConfig } from './utils/config';
import { persistData } from './persist';

export async function resolve<T extends Entry>(
	def: CollectionDef<T>,
	options: { cache?: boolean } = {}
): Promise<MaterializedCollection<T>> {
	if (options.cache !== false) {
		const persisted = await persistData.read();
		const cached = persisted ? def.fromCache?.(persisted) : undefined;

		if (cached) {
			return cached;
		}
	}

	return materializeCollection(def, processConfig());
}

export async function queryBlogData(
	queryType: 'posts' | 'categories' | 'tags'
): Promise<Record<string, Post> | string[]> {
	const { entries, indexes } = await resolve(blog);
	const taxonomies = indexes.taxonomies as { categories: string[]; tags: string[] };

	switch (queryType) {
		case 'posts': {
			return entries;
		}

		case 'categories': {
			return taxonomies.categories;
		}

		case 'tags': {
			return taxonomies.tags;
		}
	}
}

export async function queryDocsData(
	queryType: 'pages' | 'navigation'
): Promise<Record<string, Doc> | DocNavigationItem[]> {
	const { entries, indexes } = await resolve(docs);

	switch (queryType) {
		case 'pages': {
			return entries;
		}

		case 'navigation': {
			return indexes.navigation as DocNavigationItem[];
		}
	}
}
