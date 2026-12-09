import type {
	CollectionDef,
	DeriveContext,
	Doc,
	DocNavigationItem,
	Entry,
	MaterializedCollection,
	NoutiousConfig,
	SourceStamp,
} from '../types';
import type { DocsTreeNode } from './docsNavigation';
import { readFile, stat } from 'node:fs/promises';
import { fmParser } from './fmParser';
import { insertDoc, toNavigation, loadNodeConfigs } from './docsNavigation';
import { scan } from './scan';

export async function buildEntries<T extends Entry>(
	fileList: string[],
	def: CollectionDef<T>,
	config: NoutiousConfig
): Promise<Record<string, T>> {
	const results = await Promise.all(
		fileList.map(async (filePath) => {
			const raw = await readFile(filePath, 'utf-8');
			const { attributes, excerpt, body } = fmParser(raw, config);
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

async function getSourceFiles<T extends Entry>(
	def: CollectionDef<T>,
	config: NoutiousConfig
): Promise<string[]> {
	const [entryFiles, extraFiles] = await Promise.all([
		scan(def.patterns(config)),
		def.extraSources ? scan(def.extraSources(config)) : Promise.resolve([]),
	]);

	return [...entryFiles, ...extraFiles];
}

export async function collectSources(paths: string[]): Promise<SourceStamp[]> {
	const uniquePaths = Array.from(new Set(paths)).sort();
	const stamps = await Promise.all(
		uniquePaths.map(async (path) => {
			try {
				const info = await stat(path);

				return { path, mtimeMs: info.mtimeMs, size: info.size };
			} catch {
				return undefined;
			}
		})
	);

	return stamps.filter((stamp): stamp is SourceStamp => stamp !== undefined);
}

export async function sourcesMatch<T extends Entry>(
	def: CollectionDef<T>,
	config: NoutiousConfig,
	stored?: SourceStamp[]
): Promise<boolean> {
	if (!stored) {
		return false;
	}

	const current = await collectSources(await getSourceFiles(def, config));

	if (current.length !== stored.length) {
		return false;
	}

	return current.every((stamp, index) => {
		const previous = stored[index];

		return (
			previous.path === stamp.path &&
			previous.mtimeMs === stamp.mtimeMs &&
			previous.size === stamp.size
		);
	});
}

export async function materializeCollection<T extends Entry>(
	def: CollectionDef<T>,
	config: NoutiousConfig
): Promise<MaterializedCollection<T>> {
	const entryFiles = await scan(def.patterns(config));
	const extraFiles = def.extraSources ? await scan(def.extraSources(config)) : [];
	const entries = await buildEntries(entryFiles, def, config);
	const indexes: Record<string, unknown> = {};

	for (const [name, provider] of Object.entries(def.indexes ?? {})) {
		indexes[name] = await provider(entries, config);
	}

	const sources = await collectSources([...entryFiles, ...extraFiles]);

	return { entries, indexes, sources };
}

export async function transformDocsNavigation(
	pages: Record<string, Doc>,
	baseDir: string
): Promise<DocNavigationItem[]> {
	const root: DocsTreeNode = { name: '', children: new Map() };

	for (const key of Object.keys(pages)) {
		insertDoc(root, key);
	}

	await loadNodeConfigs(root, `${baseDir}/docs`);

	return toNavigation(root, pages, true);
}
