import type { CollectionDef, Doc, DocNavigationItem, Entry, NoutiousConfig, Post } from './types';
import { parse, relative } from 'pathe';
import { formatInTimeZone, toDate } from 'date-fns-tz';
import { consola } from 'consola';
import { transformDocsNavigation } from './utils/transform';

export function validateCollection(def: CollectionDef<any>): void {
	if (typeof def.name !== 'string' || def.name.length === 0) {
		throw new Error('Collection definition requires a non-empty name');
	}

	if (typeof def.patterns !== 'function') {
		throw new Error(`Collection "${def.name}" requires a patterns function`);
	}

	if (typeof def.key !== 'function') {
		throw new Error(`Collection "${def.name}" requires a key function`);
	}

	for (const [name, validator] of Object.entries(def.indexValidators ?? {})) {
		if (!def.indexes || !Object.hasOwn(def.indexes, name)) {
			throw new Error(
				`Collection "${def.name}" defines a validator for unknown index "${name}"`
			);
		}

		if (typeof validator !== 'function') {
			throw new Error(
				`Collection "${def.name}" requires a valid validator for index "${name}"`
			);
		}
	}

	for (const name of def.lazyIndexes ?? []) {
		if (!def.indexes || !Object.hasOwn(def.indexes, name)) {
			throw new Error(`Collection "${def.name}" marks unknown index "${name}" as lazy`);
		}
	}
}

export function validateCollections(defs: CollectionDef<any>[]): void {
	const names = new Set<string>();

	for (const def of defs) {
		validateCollection(def);

		if (names.has(def.name)) {
			throw new Error(`Duplicate collection "${def.name}"`);
		}

		names.add(def.name);
	}
}

export function defineCollection<T extends Entry>(def: CollectionDef<T>): CollectionDef<T> {
	validateCollection(def);

	return def;
}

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

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
	return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isTaxonomies(value: unknown): boolean {
	return isRecord(value) && isStringArray(value.categories) && isStringArray(value.tags);
}

function isDocNavigationItem(value: unknown): value is DocNavigationItem {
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

function isDocsNavigation(value: unknown): boolean {
	return Array.isArray(value) && value.every(isDocNavigationItem);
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

export const blog: CollectionDef<Post> = defineCollection<Post>({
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
		taxonomies: (entries): { categories: string[]; tags: string[] } => {
			const categories = new Set<string>();
			const tags = new Set<string>();

			for (const post of Object.values(entries)) {
				addTaxonomy(categories, post.categories);
				addTaxonomy(tags, post.tags);
			}

			return { categories: Array.from(categories), tags: Array.from(tags) };
		},
	},
	indexValidators: { taxonomies: isTaxonomies },
});

export const docs: CollectionDef<Doc> = defineCollection<Doc>({
	name: 'docs',
	patterns: (config: NoutiousConfig) => [`${config.baseDir}/docs/**/*.md`],
	extraSources: (config: NoutiousConfig) => [
		`${config.baseDir}/docs/navigation.yml`,
		`${config.baseDir}/docs/**/navigation.yml`,
	],
	key: (absPath: string, config: NoutiousConfig) =>
		relative(`${config.baseDir}/docs`, absPath).replace(/\\/g, '/').replace(/\.md$/, ''),
	derive: (frontmatter, context) => {
		const { title, order: rawOrder } = frontmatter;
		let order =
			rawOrder == null || (typeof rawOrder === 'string' && rawOrder.trim() === '')
				? undefined
				: Number(rawOrder);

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
	indexValidators: { navigation: isDocsNavigation },
});
