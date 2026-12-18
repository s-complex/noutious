import { describe, test, expect } from 'vitest';

import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'pathe';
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
		const data = JSON.parse(persistData);

		expect(data).toMatchObject({
			generator: `${pkg.name} v${pkg.version}`,
			schemaVersion: 2,
			collections: {
				blog: {
					entries: {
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
					indexes: { taxonomies: { categories: ['Default'], tags: ['Hello'] } },
				},
			},
		});
		expect(typeof data.configHash).toBe('string');
		const files = await readdir(fixtureDir);
		expect(files.some((name) => name.endsWith('.tmp'))).toBe(false);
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

	test('filters a single post by includes', async () => {
		const noutious = await createNoutious({ ...noutiousConfig });

		const post = await noutious.blog.queryPost('hello-world', {
			includes: { categories: 'Default' },
		});

		expect(post.title).toBe('Hello World');

		await expect(
			noutious.blog.queryPost('hello-world', { includes: { categories: 'Other' } })
		).rejects.toThrow(NotFoundError);
	});

	test('filters a single post by string includes', async () => {
		const noutious = await createNoutious({ ...noutiousConfig });

		const post = await noutious.blog.queryPost('hello-world', { includes: { tags: 'Hello' } });

		expect(post.title).toBe('Hello World');
	});

	test('filters a single post by array includes', async () => {
		const noutious = await createNoutious({
			...noutiousConfig,
			baseDir: './test/fixture-array',
		});

		const post = await noutious.blog.queryPost('array-includes', {
			includes: { tags: 'tech' },
		});

		expect(post.title).toBe('Array Includes');
	});

	test('invalidates the cache when config changes', async () => {
		await createNoutious({ ...noutiousConfig, persist: true, raw: true });
		const withRaw = JSON.parse(await readFile(`${fixtureDir}/data.json`, 'utf-8'));
		expect(withRaw.collections.blog.entries['hello-world'].raw).toBeTypeOf('string');

		await createNoutious({ ...noutiousConfig, persist: true, raw: false });
		const withoutRaw = JSON.parse(await readFile(`${fixtureDir}/data.json`, 'utf-8'));
		expect(withoutRaw.collections.blog.entries['hello-world'].raw).toBeUndefined();
	});

	test('keeps persisted instances isolated by config', async () => {
		const first = await createNoutious({ ...noutiousConfig, persist: true, draft: false });
		const second = await createNoutious({ ...noutiousConfig, persist: true, draft: true });

		const firstPosts = await first.blog.queryPosts();
		const secondPosts = await second.blog.queryPosts();

		expect(firstPosts.test).toBeUndefined();
		expect(secondPosts.test).toBeDefined();
	});

	test('rebuilds the cache when a source file changes', async () => {
		const baseDir = await mkdtemp(join(tmpdir(), 'noutious-'));
		const postPath = join(baseDir, 'blog', 'posts', 'post.md');
		const config = { baseDir, persist: true, raw: false, timeZone: 'Asia/Shanghai' };

		try {
			await mkdir(join(baseDir, 'blog', 'posts'), { recursive: true });
			await writeFile(
				postPath,
				'---\ntitle: Post\ndate: 2025-12-25 15:27:36\n---\n\nOLD CONTENT\n'
			);

			const first = await createNoutious(config);
			expect((await first.blog.queryPost('post')).content).toContain('OLD CONTENT');

			await new Promise((resolve) => setTimeout(resolve, 20));
			await writeFile(
				postPath,
				'---\ntitle: Post\ndate: 2025-12-25 15:27:36\n---\n\nNEW CONTENT\n'
			);

			const second = await createNoutious(config);
			expect((await second.blog.queryPost('post')).content).toContain('NEW CONTENT');
		} finally {
			await rm(baseDir, { recursive: true, force: true });
		}
	});

	test('survives concurrent persist writes', async () => {
		await expect(
			Promise.all([
				createNoutious({ ...noutiousConfig, persist: true, draft: false }),
				createNoutious({ ...noutiousConfig, persist: true, draft: true }),
			])
		).resolves.toHaveLength(2);
	});
});
