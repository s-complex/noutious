import { describe, test, expect } from 'vitest';

import { readFile } from 'node:fs/promises';
import { createNoutious, NotFoundError } from '../src/index';
import { blog } from '../src/collections';
import type { NoutiousConfig } from '../src/types';
import pkg from '../package.json';

const fixtureDir = './test/fixture';
const noutiousConfig: Partial<NoutiousConfig> = {
	baseDir: fixtureDir,
	timeZone: 'Asia/Shanghai',
	raw: true,
};

describe('blog functions test', () => {
	test('query posts', async () => {
		const noutious = await createNoutious({ ...noutiousConfig });
		const posts = await noutious.blog.queryPosts();
		expect(posts).toEqual({
			'hello-world': {
				title: 'Hello World',
				date: '2025-12-25T15:27:36+08:00',
				categories: 'Default',
				tags: 'Hello',
				excerpt: 'This is post excerpt.',
				frontmatter: {},
				content: '\nThis is post excerpt.\n\n\n\n...and the next is post content.\n',
				raw:
					'---\n' +
					'title: Hello World\n' +
					'date: 2025-12-25 15:27:36\n' +
					'categories: Default\n' +
					'tags: Hello\n' +
					'---\n' +
					'\n' +
					'This is post excerpt.\n' +
					'\n' +
					'<!-- more -->\n' +
					'\n' +
					'...and the next is post content.\n',
			},
		});
	});

	test('query categories', async () => {
		const noutious = await createNoutious({ ...noutiousConfig });
		const categories = await noutious.blog.queryCategories();
		expect(categories).toEqual(['Default']);
	});

	test('query tags', async () => {
		const noutious = await createNoutious({ ...noutiousConfig });
		const tags = await noutious.blog.queryTags();
		expect(tags).toEqual(['Hello']);
	});

	test('show drafts', async () => {
		const noutious = await createNoutious({ ...noutiousConfig, draft: true });
		const post = await noutious.blog.queryPost('test');
		expect(post).toEqual({
			title: 'Test Post',
			date: '2025-12-25T15:31:17+08:00',
			categories: undefined,
			tags: undefined,
			excerpt: 'You can only see this post when draft mode is on.',
			frontmatter: {},
			content: '\n' + 'You can only see this post when draft mode is on.\n',
			raw:
				'---\n' +
				'title: Test Post\n' +
				'date: 2025-12-25 15:31:17\n' +
				'---\n' +
				'\n' +
				'You can only see this post when draft mode is on.\n',
			surroundings: { prev: { key: 'hello-world', title: 'Hello World' }, next: undefined },
		});
	});

	test('generate persist data', async () => {
		await createNoutious({ ...noutiousConfig, persist: true });
		const persistData = await readFile(`${fixtureDir}/data.json`, 'utf-8');
		expect(JSON.parse(persistData)).toMatchObject({
			generator: `${pkg.name} v${pkg.version}`,
			blog: {
				posts: {
					'hello-world': {
						title: 'Hello World',
						date: '2025-12-25T15:27:36+08:00',
						categories: 'Default',
						tags: 'Hello',
						excerpt: 'This is post excerpt.',
						frontmatter: {},
						content:
							'\nThis is post excerpt.\n\n\n\n...and the next is post content.\n',
						raw:
							'---\n' +
							'title: Hello World\n' +
							'date: 2025-12-25 15:27:36\n' +
							'categories: Default\n' +
							'tags: Hello\n' +
							'---\n' +
							'\n' +
							'This is post excerpt.\n' +
							'\n' +
							'<!-- more -->\n' +
							'\n' +
							'...and the next is post content.\n',
					},
				},
				categories: ['Default'],
				tags: ['Hello'],
			},
		});
	});

	test('tolerates a missing or invalid date', () => {
		const context = {
			config: {
				baseDir: './test/fixture',
				persist: false,
				draft: false,
				excerpt: '<!-- more -->',
				timeZone: 'Asia/Shanghai',
				raw: false,
			},
			raw: '',
			excerpt: '',
			body: '',
			key: 'no-date',
			filePath: '/tmp/no-date.md',
		};

		const missing = blog.derive!({ title: 'No Date' }, context);
		const invalid = blog.derive!({ title: 'Bad Date', date: 'TBD' }, context);
		const untitled = blog.derive!({}, context);

		expect(missing.fields.date).toBeUndefined();
		expect(invalid.fields.date).toBeUndefined();
		expect(untitled.fields.title).toBe('no-date');
	});

	test('keeps config isolated between instances', async () => {
		const first = await createNoutious({ ...noutiousConfig, baseDir: './test/fixture' });
		const second = await createNoutious({
			...noutiousConfig,
			baseDir: './test/fixture-second',
		});

		const firstPosts = await first.blog.queryPosts();
		const secondPosts = await second.blog.queryPosts();

		expect(Object.keys(firstPosts)).toEqual(['hello-world']);
		expect(Object.keys(secondPosts)).toEqual(['second']);
	});

	test('throws NotFoundError for a missing post', async () => {
		const noutious = await createNoutious({ ...noutiousConfig });

		await expect(noutious.blog.queryPost('missing')).rejects.toThrow(NotFoundError);
	});

	test('filters posts by includes', async () => {
		const noutious = await createNoutious({ ...noutiousConfig });
		const posts = await noutious.blog.queryPosts({ includes: { categories: 'Default' } });

		expect(Object.keys(posts)).toEqual(['hello-world']);
	});
});
