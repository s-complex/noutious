import type { Post, Doc, DocNavigationItem } from '../types';
import type { DocsTreeNode } from './docsNavigation';
import { readFile } from 'node:fs/promises';
import { parse, relative } from 'pathe';
import { fmParser } from './fmParser';
import { formatInTimeZone } from 'date-fns-tz';
import { insertDoc, toNavigation, loadNodeConfigs } from './docsNavigation';
import { processConfig } from './config';
import { consola } from 'consola';

export async function transformBlogPosts(
	fileList: string[],
	timeZone: string
): Promise<Record<string, Post>> {
	const config = processConfig();
	const posts: Record<string, Post> = {};

	const results = await Promise.all(
		fileList.map(async (path) => {
			const raw = await readFile(path, 'utf-8');
			const { attributes, excerpt, body } = fmParser(raw);
			const { title, date, categories, tags, description, ...frontmatter } = attributes;

			const post: Post = {
				title,
				date: formatInTimeZone(date, timeZone, "yyyy-MM-dd'T'HH:mm:ssXXX"),
				categories,
				tags,
				excerpt: description || excerpt,
				frontmatter,
				content: body,
				...(config.raw ? { raw } : {}),
			};

			return { key: parse(path).name, post };
		})
	);

	for (const { key, post } of results) {
		posts[key] = post;
	}

	return posts;
}

export async function transformBlogTaxonomies(
	fileList: string[]
): Promise<{ categories: string[]; tags: string[] }> {
	const categories = new Set<string>();
	const tags = new Set<string>();
	const datas = await Promise.all(
		fileList.map(async (path) => {
			const raw = await readFile(path, 'utf-8');
			const { attributes } = fmParser(raw);
			return attributes as any;
		})
	);

	for (const data of datas) {
		const catList = [].concat(data.categories || []);
		const tagList = [].concat(data.tags || []);

		catList.forEach((c: string) => categories.add(c));
		tagList.forEach((t: string) => tags.add(t));
	}

	return { categories: Array.from(categories), tags: Array.from(tags) };
}

export async function transformDocs(fileList: string[]): Promise<Record<string, Doc>> {
	const config = processConfig();
	const docs: Record<string, Doc> = {};

	const results = await Promise.all(
		fileList.map(async (filePath) => {
			const raw = await readFile(filePath, 'utf-8');
			const { attributes, body } = fmParser(raw);

			const { title, order: rawOrder, ...frontmatter } = attributes;

			const path = relative(`${config.baseDir}/docs`, filePath)
				.replace(/\\/g, '/')
				.replace(/\.md$/, '');

			const order = rawOrder === undefined ? undefined : Number(rawOrder);

			if (order !== undefined && !Number.isFinite(order)) {
				consola.error(new Error(`Invalid order in "${filePath}"`));
			}

			const doc: Doc = {
				title: title || parse(filePath).name,
				order,
				frontmatter,
				content: body,
				...(config.raw ? { raw } : {}),
			};

			return { path, doc };
		})
	);

	for (const { path, doc } of results) {
		docs[path] = doc;
	}

	return docs;
}

export async function transformDocsNavigation(
	pages: Record<string, Doc>
): Promise<DocNavigationItem[]> {
    const root: DocsTreeNode = {
        name: '',
        children: new Map(),
    };

    for (const key of Object.keys(pages)) {
        insertDoc(root, key);
    }

    await loadNodeConfigs(root, `${processConfig().baseDir}/docs`);

    return toNavigation(root, pages, true);
}
