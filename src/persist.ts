import { scan } from './utils/scan';
import { processConfig } from './utils/config';
import {
	transformBlogPosts,
	transformBlogTaxonomies,
	transformDocs,
	transformDocsNavigation,
} from './utils/transform';
import type { Data } from './types';
import pkg from '../package.json';
import { readFile, writeFile } from 'node:fs/promises';

export const persistData = {
	async write(): Promise<void> {
		const config = processConfig();
		const blogFileList = await scan('blog');
		const docsFileList = await scan('docs');

		const [posts, { categories, tags }, docs] = await Promise.all([
			transformBlogPosts(blogFileList, config.timeZone),
			transformBlogTaxonomies(blogFileList),
			transformDocs(docsFileList),
		]);

		const docsNavigation = await transformDocsNavigation(docs);

		const result: Data = {
			generator: `${pkg.name} v${pkg.version}`,
			blog: { posts, categories, tags },
			docs: { pages: docs, navigation: docsNavigation },
		};

		await writeFile(`${config.baseDir}/data.json`, JSON.stringify(result, null, 2));
	},

	async read(): Promise<Data | undefined> {
		const config = processConfig();
		const dataFilePath = `${config.baseDir}/data.json`;

		if (!config.persist) {
			return undefined;
		}

		try {
			const raw = await readFile(dataFilePath, 'utf-8');
			return JSON.parse(raw) as Data;
		} catch {
			return undefined;
		}
	},
};
