import { materializeCollection } from './utils/transform';
import { processConfig } from './utils/config';
import { blog, docs } from './collections';
import type { Data, DocNavigationItem } from './types';
import pkg from '../package.json';
import { readFile, writeFile } from 'node:fs/promises';

export const persistData = {
	async write(): Promise<void> {
		const config = processConfig();
		const [blogData, docsData] = await Promise.all([
			materializeCollection(blog, config),
			materializeCollection(docs, config),
		]);

		const { categories, tags } = blogData.indexes.taxonomies as {
			categories: string[];
			tags: string[];
		};

		const result: Data = {
			generator: `${pkg.name} v${pkg.version}`,
			blog: { posts: blogData.entries, categories, tags },
			docs: {
				pages: docsData.entries,
				navigation: docsData.indexes.navigation as DocNavigationItem[],
			},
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
