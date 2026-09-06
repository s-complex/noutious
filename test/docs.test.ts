import { describe, expect, test } from 'vitest';
import { createNoutious } from '../src/index';
import { scan } from '../src/utils/scan';
import { transformDocs, transformDocsNavigation } from '../src/utils/transform';
import { processConfig } from '../src/utils/config';
import type { NoutiousConfig } from '../src/types';

const config: Partial<NoutiousConfig> = {
	baseDir: './test/fixture',
	persist: false,
	raw: false,
};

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
		processConfig(config);
		const fileList = await scan('docs');
		const pages = await transformDocs(fileList);
		const navigation = transformDocsNavigation(pages);

		expect(navigation).toEqual([
			{
				title: 'Guide',
				children: [
					{
						title: 'Installation',
						path: 'guide/install',
					},
					{
						title: 'Advanced',
						children: [
							{
								title: 'Configuration',
								path: 'guide/advanced/config',
							},
						],
					},
					{
						title: 'Introduction',
						path: 'guide/intro',
					},
				],
			},
			{
				title: 'Reference',
				children: [
					{
						title: 'API Reference',
						path: 'reference/api',
					},
				],
			},
		]);
	});

	test('queries a page by key', async () => {
		const noutious = await createNoutious(config);
		const page = await noutious.docs.queryPage('guide/install');

		expect(page).toMatchObject({
			title: 'Installation',
			order: 1,
		});
	});

	test('throws for a missing page', async () => {
		const noutious = await createNoutious(config);

		await expect(noutious.docs.queryPage('guide/missing')).rejects.toThrow(
			'Doc page "guide/missing" not found'
		);
	});

	test('reuses page and navigation promises within an instance', async () => {
		const noutious = await createNoutious(config);

		const firstPages = await noutious.docs.queryPages();
		const secondPages = await noutious.docs.queryPages();
		const firstNavigation = await noutious.docs.queryNavigation();
		const secondNavigation = await noutious.docs.queryNavigation();

		expect(secondPages).toBe(firstPages);
		expect(secondNavigation).toBe(firstNavigation);
	});
});
