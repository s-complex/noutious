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
import { parse, relative, resolve as resolvePath } from 'pathe';
import { fmParser } from './fmParser';
import { insertDoc, toNavigation, loadNodeConfigs } from './docsNavigation';
import { scan } from './scan';

function defaultDerive<T extends Entry>(
	frontmatter: Record<string, any>,
	context: DeriveContext
): { fields: Omit<T, 'frontmatter'>; consumed: string[] } {
	const { title } = frontmatter;

	return {
		fields: {
			title: title || parse(context.filePath).name,
			content: context.body,
			excerpt: context.excerpt,
			...(context.config.raw ? { raw: context.raw } : {}),
		} as Omit<T, 'frontmatter'>,
		consumed: ['title'],
	};
}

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
			const derive = def.derive ?? defaultDerive;
			const { fields, consumed } = derive(attributes, context);
			const frontmatter = Object.fromEntries(
				Object.entries(attributes).filter(([name]) => !consumed.includes(name))
			);
			const entry = Object.fromEntries(
				Object.entries({ ...fields, frontmatter }).filter(
					([, value]) => value !== undefined
				)
			) as unknown as T;

			return { key, fields: entry };
		})
	);

	const entries: Record<string, T> = Object.create(null);

	for (const { key, fields } of results) {
		if (Object.prototype.hasOwnProperty.call(entries, key)) {
			throw new Error(`Duplicate key "${key}" in collection "${def.name}"`);
		}

		entries[key] = fields;
	}

	return entries;
}

async function getSourceFiles<T extends Entry>(
	def: CollectionDef<T>,
	config: NoutiousConfig
): Promise<string[]> {
	const [entryFiles, extraFiles] = await Promise.all([
		scan(def.patterns(config), config.baseDir),
		def.extraSources ? scan(def.extraSources(config), config.baseDir) : Promise.resolve([]),
	]);

	return [...entryFiles, ...extraFiles];
}

export async function collectSources(paths: string[], baseDir: string): Promise<SourceStamp[]> {
	const root = resolvePath(baseDir);
	const uniquePaths = Array.from(new Set(paths)).sort();
	const stamps = await Promise.all(
		uniquePaths.map(async (path) => {
			try {
				const info = await stat(path);

				return { path: relative(root, path), mtimeMs: info.mtimeMs, size: info.size };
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

	const current = await collectSources(await getSourceFiles(def, config), config.baseDir);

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
	const entryFiles = await scan(def.patterns(config), config.baseDir);
	const extraFiles = def.extraSources ? await scan(def.extraSources(config), config.baseDir) : [];
	const sources = await collectSources([...entryFiles, ...extraFiles], config.baseDir);
	const entries = await buildEntries(entryFiles, def, config);
	const indexes: Record<string, unknown> = {};

	for (const [name, provider] of Object.entries(def.indexes ?? {})) {
		if (def.lazyIndexes?.includes(name)) {
			continue;
		}

		indexes[name] = await provider(entries, config);
	}

	return { entries, indexes, sources, version: def.version };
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
