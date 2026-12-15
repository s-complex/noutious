import { describe, expect, test } from 'vitest';
import { createNoutious, NotFoundError } from '../src/index';
import { materializeCollection } from '../src/utils/transform';
import { processConfig } from '../src/utils/config';
import { docs } from '../src/collections';
import type { DocNavigationItem, NoutiousConfig } from '../src/types';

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

	test('fails fast when navigation.yml is invalid', async () => {
		await expect(
			createNoutious({ baseDir: './test/fixture-invalid', persist: false, raw: false })
		).rejects.toThrow('invalid order');
	});

	test('uses frontmatter titles for index page navigation titles', async () => {
		const config: Partial<NoutiousConfig> = {
			baseDir: './test/fixture-index',
			persist: false,
			raw: false,
		};

		const resolved = processConfig(config);
		const { indexes } = await materializeCollection(docs, resolved);
		const navigation = indexes.navigation as DocNavigationItem[];

		expect(navigation).toEqual([{ title: 'Guide Landing Page', path: 'guide/index' }]);
	});

	test('treats empty order as unset and preserves zero', async () => {
		const config: Partial<NoutiousConfig> = {
			baseDir: './test/fixture-order',
			persist: false,
			raw: false,
		};

		const resolved = processConfig(config);
		const { entries, indexes } = await materializeCollection(docs, resolved);

		expect(entries['guide/empty-order'].order).toBeUndefined();
		expect(entries['guide/zero-order'].order).toBe(0);

		const navigation = indexes.navigation as DocNavigationItem[];

		expect(navigation).toEqual([
			{
				title: 'Guide',
				children: [
					{ title: 'Zero Order', path: 'guide/zero-order' },
					{ title: 'Empty Order', path: 'guide/empty-order' },
				],
			},
		]);
	});

	test('uses Home as the navigation title for root index page without title', async () => {
		const config: Partial<NoutiousConfig> = {
			baseDir: './test/fixture-root-index',
			persist: false,
			raw: false,
		};

		const resolved = processConfig(config);
		const { indexes } = await materializeCollection(docs, resolved);
		const navigation = indexes.navigation as DocNavigationItem[];

		expect(navigation).toEqual([{ title: 'Home', path: 'index' }]);
	});
});
