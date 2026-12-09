import type {
	CollectionDef,
	DeriveContext,
	Doc,
	DocNavigationItem,
	Entry,
	MaterializedCollection,
	NoutiousConfig,
} from '../types';
import type { DocsTreeNode } from './docsNavigation';
import { readFile } from 'node:fs/promises';
import { fmParser } from './fmParser';
import { insertDoc, toNavigation, loadNodeConfigs } from './docsNavigation';
import { processConfig } from './config';
import { scan } from './scan';

export async function buildEntries<T extends Entry>(
	fileList: string[],
	def: CollectionDef<T>,
	config: NoutiousConfig
): Promise<Record<string, T>> {
	const results = await Promise.all(
		fileList.map(async (filePath) => {
			const raw = await readFile(filePath, 'utf-8');
			const { attributes, excerpt, body } = fmParser(raw);
			const key = def.key(filePath, config);
			const context: DeriveContext = { config, raw, excerpt, body, key, filePath };

			if (!def.derive) {
				return { key, fields: attributes as T };
			}

			const { fields, consumed } = def.derive(attributes, context);
			const frontmatter = Object.fromEntries(
				Object.entries(attributes).filter(([name]) => !consumed.includes(name))
			);

			return { key, fields: { ...fields, frontmatter } as T };
		})
	);

	const entries: Record<string, T> = {};

	for (const { key, fields } of results) {
		entries[key] = fields;
	}

	return entries;
}

export async function materializeCollection<T extends Entry>(
	def: CollectionDef<T>,
	config: NoutiousConfig
): Promise<MaterializedCollection<T>> {
	const fileList = await scan(def.patterns(config));
	const entries = await buildEntries(fileList, def, config);
	const indexes: Record<string, unknown> = {};

	for (const [name, provider] of Object.entries(def.indexes ?? {})) {
		indexes[name] = await provider(entries, config);
	}

	return { entries, indexes };
}

export async function transformDocsNavigation(
	pages: Record<string, Doc>
): Promise<DocNavigationItem[]> {
	const root: DocsTreeNode = { name: '', children: new Map() };

	for (const key of Object.keys(pages)) {
		insertDoc(root, key);
	}

	await loadNodeConfigs(root, `${processConfig().baseDir}/docs`);

	return toNavigation(root, pages, true);
}
