import { afterEach, describe, expect, test } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'pathe';
import { createNoutious, NotFoundError } from '../src/index';
import { materializeCollection } from '../src/utils/transform';
import { processConfig } from '../src/utils/config';
import { docs } from '../src/collections';
import type { NoutiousConfig } from '../src/types';

const config: Partial<NoutiousConfig> = { baseDir: './test/fixture', persist: false, raw: false };
const tempDirs: string[] = [];

async function createTempDocs(files: Record<string, string>): Promise<string> {
	const baseDir = await mkdtemp(join(tmpdir(), 'noutious-docs-'));

	tempDirs.push(baseDir);

	for (const [path, content] of Object.entries(files)) {
		const filePath = join(baseDir, 'docs', path);

		await mkdir(dirname(filePath), { recursive: true });
		await writeFile(filePath, content, 'utf-8');
	}

	return baseDir;
}

afterEach(async () => {
	await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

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

	test('fails fast when navigation.yml is invalid', async () => {
		await expect(
			createNoutious({ baseDir: './test/fixture-invalid', persist: false, raw: false })
		).rejects.toThrow('invalid order');
	});

	test('treats an empty page order as undefined', async () => {
		const baseDir = await createTempDocs({
			'empty-order.md': '---\ntitle: Empty Order\norder:\n---\n',
			'empty-string-order.md': "---\ntitle: Empty String Order\norder: ''\n---\n",
			'ordered.md': '---\ntitle: Ordered\norder: 1\n---\n',
		});
		const noutious = await createNoutious({ baseDir, persist: false, raw: false });
		const pages = await noutious.docs.queryPages();
		const navigation = await noutious.docs.queryNavigation();

		expect(pages['empty-order'].order).toBeUndefined();
		expect(pages['empty-string-order'].order).toBeUndefined();
		expect(pages['ordered'].order).toBe(1);

		const titles = navigation.map((item) => item.title);

		expect(titles[0]).toBe('Ordered');
		expect(titles.indexOf('Empty Order')).toBeGreaterThan(0);
		expect(titles.indexOf('Empty String Order')).toBeGreaterThan(0);
	});

	test('treats an empty navigation order as undefined', async () => {
		const baseDir = await createTempDocs({
			'alpha/navigation.yml': 'title: Alpha\norder: 1\n',
			'alpha/page.md': '---\ntitle: Alpha Page\n---\n',
			'beta/navigation.yml': 'title: Beta\norder:\n',
			'beta/page.md': '---\ntitle: Beta Page\n---\n',
			'gamma/navigation.yml': "title: Gamma\norder: ''\n",
			'gamma/page.md': '---\ntitle: Gamma Page\n---\n',
		});
		const noutious = await createNoutious({ baseDir, persist: false, raw: false });
		const navigation = await noutious.docs.queryNavigation();

		expect(navigation.map((item) => item.title)).toEqual(['Alpha', 'Beta', 'Gamma']);
	});

	test('falls back to the parent directory name for untitled index pages', async () => {
		const baseDir = await createTempDocs({
			'guide/index.md': '---\n---\n\nGuide home.\n',
			'guide/setup.md': 'Setup instructions.\n',
			'index.md': 'Docs home.\n',
		});
		const noutious = await createNoutious({ baseDir, persist: false, raw: false });
		const pages = await noutious.docs.queryPages();

		expect(pages['index'].title).toBe('docs');
		expect(pages['guide/index'].title).toBe('guide');
		expect(pages['guide/setup'].title).toBe('setup');
	});
});
