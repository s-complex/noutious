import { describe, test, expect } from 'vitest';

import { mkdir, mkdtemp, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'pathe';
import { createNoutious, defineCollection } from '../src/index';

async function createFixture() {
	const baseDir = await mkdtemp(join(tmpdir(), 'noutious-persist-'));

	await mkdir(join(baseDir, 'blog', 'posts'), { recursive: true });
	await mkdir(join(baseDir, 'docs'), { recursive: true });

	return {
		baseDir,
		config: { baseDir, persist: true, timeZone: 'Asia/Shanghai' },
		cachePath: join(baseDir, 'data.json'),
	};
}

describe('persist functions test', () => {
	test('does not rewrite the cache when all collections are cache hits', async () => {
		const fixture = await createFixture();

		try {
			await createNoutious(fixture.config);

			const originalContent = await readFile(fixture.cachePath, 'utf-8');

			// Set an old modification time so an unnecessary write can be detected.
			const oldTime = new Date('2020-01-01T00:00:00.000Z');
			await utimes(fixture.cachePath, oldTime, oldTime);

			const before = await stat(fixture.cachePath);

			await createNoutious(fixture.config);

			const after = await stat(fixture.cachePath);
			const currentContent = await readFile(fixture.cachePath, 'utf-8');

			expect(after.mtimeMs).toBe(before.mtimeMs);
			expect(currentContent).toBe(originalContent);
		} finally {
			await rm(fixture.baseDir, { recursive: true, force: true });
		}
	});

	test.each(['generator', 'schemaVersion', 'configHash'] as const)(
		'rebuilds the cache when %s does not match',
		async (field) => {
			const fixture = await createFixture();

			try {
				await createNoutious(fixture.config);

				const original = JSON.parse(await readFile(fixture.cachePath, 'utf-8')) as Record<
					string,
					unknown
				>;

				const corrupted = { ...original };

				switch (field) {
					case 'generator':
						corrupted.generator = 'invalid-generator';
						break;
					case 'schemaVersion':
						corrupted.schemaVersion = -1;
						break;
					case 'configHash':
						corrupted.configHash = 'invalid-config-hash';
						break;
				}

				await writeFile(fixture.cachePath, JSON.stringify(corrupted));

				await createNoutious(fixture.config);

				const rebuilt = JSON.parse(await readFile(fixture.cachePath, 'utf-8')) as Record<
					string,
					unknown
				>;

				expect(rebuilt.generator).toBe(original.generator);
				expect(rebuilt.schemaVersion).toBe(original.schemaVersion);
				expect(rebuilt.configHash).toBe(original.configHash);
			} finally {
				await rm(fixture.baseDir, { recursive: true, force: true });
			}
		}
	);

	test.each(['entries', 'indexes', 'sources', 'version'] as const)(
		'rebuilds the cache when collection %s is invalid',
		async (field) => {
			const fixture = await createFixture();

			try {
				await writeFile(
					join(fixture.baseDir, 'blog', 'posts', 'post.md'),
					'---\ntitle: Post\ndate: 2025-12-25 15:27:36\n---\n\nPost content\n'
				);

				await createNoutious(fixture.config);

				const original = JSON.parse(await readFile(fixture.cachePath, 'utf-8'));

				const corrupted = structuredClone(original);
				const collection = corrupted.collections.blog;

				switch (field) {
					case 'entries':
						collection.entries.post = {};
						break;
					case 'indexes':
						collection.indexes = [];
						break;
					case 'sources':
						collection.sources = [{ path: 123 }];
						break;
					case 'version':
						collection.version = 'invalid-version';
						break;
				}

				await writeFile(fixture.cachePath, JSON.stringify(corrupted));

				await createNoutious(fixture.config);

				const rebuilt = JSON.parse(await readFile(fixture.cachePath, 'utf-8'));

				expect(rebuilt.collections.blog.entries.post.title).toBe('Post');
				expect(rebuilt.collections.blog.indexes.taxonomies).toEqual({
					categories: [],
					tags: [],
				});
				expect(rebuilt.collections.blog.sources).toEqual(original.collections.blog.sources);
				expect(rebuilt.collections.blog.version).toBe(original.collections.blog.version);
			} finally {
				await rm(fixture.baseDir, { recursive: true, force: true });
			}
		}
	);

	test('allows missing lazy indexes in persisted collections', async () => {
		const fixture = await createFixture();

		const collection = defineCollection({
			name: 'custom',
			patterns: () => [],
			key: (filePath: string) => filePath,
			indexes: { lazy: () => ({ ready: true }) },
			lazyIndexes: ['lazy'],
		});

		try {
			await createNoutious({ ...fixture.config, collections: [collection] });

			const original = JSON.parse(await readFile(fixture.cachePath, 'utf-8'));

			expect(original.collections.custom.indexes.lazy).toBeUndefined();

			const oldTime = new Date('2020-01-01T00:00:00.000Z');
			await utimes(fixture.cachePath, oldTime, oldTime);

			const before = await stat(fixture.cachePath);

			await createNoutious({ ...fixture.config, collections: [collection] });

			const after = await stat(fixture.cachePath);

			expect(after.mtimeMs).toBe(before.mtimeMs);
		} finally {
			await rm(fixture.baseDir, { recursive: true, force: true });
		}
	});

	test('rebuilds the cache when blog taxonomies are invalid', async () => {
		const fixture = await createFixture();

		try {
			await writeFile(
				join(fixture.baseDir, 'blog', 'posts', 'post.md'),
				'---\ntitle: Post\ndate: 2025-12-25 15:27:36\ncategories: Tech\ntags: TypeScript\n---\n\nPost content\n'
			);

			await createNoutious(fixture.config);

			const original = JSON.parse(await readFile(fixture.cachePath, 'utf-8'));

			const corrupted = structuredClone(original);
			corrupted.collections.blog.indexes.taxonomies = { categories: 123, tags: [] };

			await writeFile(fixture.cachePath, JSON.stringify(corrupted));

			const noutious = await createNoutious(fixture.config);

			expect(await noutious.blog.queryCategories()).toEqual(['Tech']);
			expect(await noutious.blog.queryTags()).toEqual(['TypeScript']);

			const rebuilt = JSON.parse(await readFile(fixture.cachePath, 'utf-8'));

			expect(rebuilt.collections.blog.indexes.taxonomies).toEqual({
				categories: ['Tech'],
				tags: ['TypeScript'],
			});
		} finally {
			await rm(fixture.baseDir, { recursive: true, force: true });
		}
	});

	test('rebuilds the cache when docs navigation is invalid', async () => {
		const fixture = await createFixture();

		try {
			await writeFile(
				join(fixture.baseDir, 'docs', 'guide.md'),
				'---\ntitle: Guide\n---\n\nGuide content\n'
			);

			await createNoutious(fixture.config);

			const original = JSON.parse(await readFile(fixture.cachePath, 'utf-8'));

			const corrupted = structuredClone(original);
			corrupted.collections.docs.indexes.navigation = { invalid: true };

			await writeFile(fixture.cachePath, JSON.stringify(corrupted));

			const noutious = await createNoutious(fixture.config);

			expect(await noutious.docs.queryNavigation()).toEqual([
				{ title: 'Guide', path: 'guide' },
			]);

			const rebuilt = JSON.parse(await readFile(fixture.cachePath, 'utf-8'));

			expect(rebuilt.collections.docs.indexes.navigation).toEqual([
				{ title: 'Guide', path: 'guide' },
			]);
		} finally {
			await rm(fixture.baseDir, { recursive: true, force: true });
		}
	});
});
