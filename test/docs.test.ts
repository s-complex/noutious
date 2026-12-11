import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { createNoutious, NotFoundError } from '../src/index';
import { materializeCollection } from '../src/utils/transform';
import { processConfig } from '../src/utils/config';
import { docs } from '../src/collections';
import type { NoutiousConfig } from '../src/types';

const config: Partial<NoutiousConfig> = { baseDir: './test/fixture', persist: false, raw: false };

describe('docs functions test', () => {
	test('transforms markdown files using relative keys', async () => {
		const noutious = await createNoutious(config);
		const pages = await noutious.docs.queryPages();

		expect(Object.keys(pages)).toEqual(
			expect.arrayContaining([
				'guide/intro',
				'guide/install',
				'guide/advanced/config',
				'reference/api',
			])
		);

		expect(pages['guide/intro']).toMatchObject({
			title: 'Introduction',
			order: 10,
			content: expect.stringContaining('Welcome to the guide.'),
		});
	});

	test('generates navigation ordered within each directory', async () => {
		const resolved = processConfig(config);
		const { indexes } = await materializeCollection(docs, resolved);
		const navigation = indexes.navigation;

		expect(navigation).toEqual([
			{
				title: 'Guide',
				children: [
					{ title: 'Installation', path: 'guide/install' },
					{
						title: 'Advanced',
						children: [{ title: 'Configuration', path: 'guide/advanced/config' }],
					},
					{ title: 'Introduction', path: 'guide/intro' },
				],
			},
			{ title: 'Reference', children: [{ title: 'API Reference', path: 'reference/api' }] },
		]);
	});

	test('queries a page by key', async () => {
		const noutious = await createNoutious(config);
		const page = await noutious.docs.queryPage('guide/install');

		expect(page).toMatchObject({ title: 'Installation', order: 1 });
	});

	test('throws for a missing page', async () => {
		const noutious = await createNoutious(config);

		await expect(noutious.docs.queryPage('guide/missing')).rejects.toThrow(NotFoundError);
	});

	test('queries pages and navigation within one instance', async () => {
		const noutious = await createNoutious(config);

		const firstPages = await noutious.docs.queryPages();
		const secondPages = await noutious.docs.queryPages();
		const firstNavigation = await noutious.docs.queryNavigation();
		const secondNavigation = await noutious.docs.queryNavigation();

		expect(secondPages).toEqual(firstPages);
		expect(secondNavigation).toEqual(firstNavigation);
	});

	test('ignores blank order values but preserves explicit zero in generated navigation', async () => {
		await withDocs(
			{
				'first.md': '---\norder: 1\n---\nFirst',
				'zero.md': '---\norder: 0\n---\nZero',
				'blank.md': '---\norder:\n---\nBlank',
				'space.md': "---\norder: '  '\n---\nWhitespace",
				'empty/navigation.yml': "order: ''",
				'empty/readme.md': 'Empty',
			},
			async (baseDir) => {
				const noutious = await createNoutious({ baseDir });
				const pages = await noutious.docs.queryPages();

				expect(pages.zero.order).toBe(0);
				expect(pages.blank.order).toBeUndefined();
				expect(pages.space.order).toBeUndefined();
				expect(await noutious.docs.queryNavigation()).toEqual([
					{ title: 'zero', path: 'zero' },
					{ title: 'first', path: 'first' },
					{ title: 'blank', path: 'blank' },
					{ title: 'Empty', children: [{ title: 'readme', path: 'empty/readme' }] },
					{ title: 'space', path: 'space' },
				]);
			}
		);
	});

	test('uses the directory name for an untitled index but keeps explicit titles', async () => {
		await withDocs(
			{
				'index.md': 'Root',
				'getting-started/index.md': 'Getting started',
				'literal/index.md': '---\ntitle: index\n---\nExplicit title',
				'override/index.md': '---\ntitle: Frontmatter\n---\nPage',
				'override/navigation.yml': 'title: Navigation override',
			},
			async (baseDir) => {
				const noutious = await createNoutious({ baseDir });

				expect(await noutious.docs.queryNavigation()).toEqual([
					{
						title: 'Docs',
						path: 'index',
						children: [
							{ title: 'Getting Started', path: 'getting-started/index' },
							{ title: 'index', path: 'literal/index' },
							{ title: 'Navigation override', path: 'override/index' },
						],
					},
					{ title: 'Getting Started', path: 'getting-started/index' },
					{ title: 'index', path: 'literal/index' },
					{ title: 'Navigation override', path: 'override/index' },
				]);
			}
		);
	});

	test('rebuilds a persisted docs collection from before the navigation fix', async () => {
		await withDocs({ 'index.md': 'Root' }, async (baseDir) => {
			await createNoutious({ baseDir, persist: true });

			const cachePath = join(baseDir, 'data.json');
			const cache = JSON.parse(await readFile(cachePath, 'utf8'));
			delete cache.collections.docs.version;
			cache.collections.docs.entries.index.title = 'index';
			cache.collections.docs.indexes.navigation[0].title = 'index';
			await writeFile(cachePath, JSON.stringify(cache), 'utf8');

			const noutious = await createNoutious({ baseDir, persist: true });
			expect(await noutious.docs.queryNavigation()).toEqual([
				{ title: 'Docs', path: 'index' },
			]);
		});
	});

	test('fails fast when navigation.yml is invalid', async () => {
		await expect(
			createNoutious({ baseDir: './test/fixture-invalid', persist: false, raw: false })
		).rejects.toThrow('invalid order');
	});
});

async function withDocs(
	files: Record<string, string>,
	check: (baseDir: string) => Promise<void>
): Promise<void> {
	const baseDir = await mkdtemp(join(tmpdir(), 'noutious-docs-'));

	try {
		for (const [relativePath, content] of Object.entries(files)) {
			const path = join(baseDir, 'docs', relativePath);
			await mkdir(dirname(path), { recursive: true });
			await writeFile(path, content, 'utf8');
		}

		await check(baseDir);
	} finally {
		await rm(baseDir, { recursive: true, force: true });
	}
}
