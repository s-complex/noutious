import type { CollectionDef, Data, Doc, NoutiousConfig, Post } from './types';
import { parse, relative } from 'pathe';
import { formatInTimeZone, toDate } from 'date-fns-tz';
import { consola } from 'consola';
import { transformDocsNavigation } from './utils/transform';

function toIsoDate(value: unknown, timeZone: string): string | undefined {
	if (value === undefined || value === null || value === '') {
		return undefined;
	}

	const date = toDate(value as string, { timeZone });

	if (Number.isNaN(date.getTime())) {
		return undefined;
	}

	return formatInTimeZone(date, timeZone, "yyyy-MM-dd'T'HH:mm:ssXXX");
}

function addTaxonomy(set: Set<string>, value?: string | string[]): void {
	if (!value) {
		return;
	}

	if (Array.isArray(value)) {
		for (const item of value) {
			set.add(item);
		}
	} else {
		set.add(value);
	}
}

export const blog: CollectionDef<Post> = {
	name: 'blog',
	patterns: (config: NoutiousConfig) => {
		const files = [`${config.baseDir}/blog/posts/**/*.md`];

		if (config.draft) {
			files.push(`${config.baseDir}/blog/drafts/**/*.md`);
		}

		return files;
	},
	key: (absPath: string) => parse(absPath).name,
	derive: (frontmatter, context) => {
		const { title, date, categories, tags, description } = frontmatter;

		return {
			fields: {
				title: title || parse(context.filePath).name,
				date: toIsoDate(date, context.config.timeZone),
				categories,
				tags,
				excerpt: description || context.excerpt,
				content: context.body,
				...(context.config.raw ? { raw: context.raw } : {}),
			},
			consumed: ['title', 'date', 'categories', 'tags', 'description'],
		};
	},
	indexes: {
		taxonomies: (entries) => {
			const categories = new Set<string>();
			const tags = new Set<string>();

			for (const post of Object.values(entries)) {
				addTaxonomy(categories, post.categories);
				addTaxonomy(tags, post.tags);
			}

			return { categories: Array.from(categories), tags: Array.from(tags) };
		},
	},
	fromCache: (data: Data) => {
		const posts = data.blog?.posts;
		const categories = data.blog?.categories;
		const tags = data.blog?.tags;

		if (!posts || Object.keys(posts).length === 0) {
			return undefined;
		}

		if (!Array.isArray(categories) || !Array.isArray(tags)) {
			return undefined;
		}

		return { entries: posts, indexes: { taxonomies: { categories, tags } } };
	},
};

export const docs: CollectionDef<Doc> = {
	name: 'docs',
	patterns: (config: NoutiousConfig) => [`${config.baseDir}/docs/**/*.md`],
	key: (absPath: string, config: NoutiousConfig) =>
		relative(`${config.baseDir}/docs`, absPath).replace(/\\/g, '/').replace(/\.md$/, ''),
	derive: (frontmatter, context) => {
		const { title, order: rawOrder } = frontmatter;
		let order = rawOrder === undefined ? undefined : Number(rawOrder);

		if (order !== undefined && !Number.isFinite(order)) {
			consola.error(new Error(`Invalid order in "${context.filePath}"`));
			order = undefined;
		}

		return {
			fields: {
				title: title || parse(context.filePath).name,
				order,
				content: context.body,
				...(context.config.raw ? { raw: context.raw } : {}),
			},
			consumed: ['title', 'order'],
		};
	},
	indexes: { navigation: (entries, config) => transformDocsNavigation(entries, config.baseDir) },
	fromCache: (data: Data) => {
		const pages = data.docs?.pages;
		const navigation = data.docs?.navigation;

		if (!pages || !Array.isArray(navigation)) {
			return undefined;
		}

		return { entries: pages, indexes: { navigation } };
	},
};
