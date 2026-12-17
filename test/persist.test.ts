import { describe, test, expect, vi } from 'vitest';

import { mkdir, mkdtemp, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'pathe';
import { createNoutious, defineCollection } from '../src/index';
import { consola } from 'consola';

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

type Fixture = Awaited<ReturnType<typeof createFixture>>;

async function readCache(fixture: Fixture) {
	return JSON.parse(await readFile(fixture.cachePath, 'utf-8'));
}

async function writeCache(fixture: Fixture, cache: unknown): Promise<void> {
	await writeFile(fixture.cachePath, JSON.stringify(cache));
}

async function withFixture<T>(callback: (fixture: Fixture) => Promise<T>): Promise<T> {
	const fixture = await createFixture();

	try {
		return await callback(fixture);
	} finally {
		await rm(fixture.baseDir, { recursive: true, force: true });
	}
}

function makeIndexedCollection(validator?: (value: unknown) => boolean, lazy = false) {
	return defineCollection({
		name: 'custom',
		patterns: () => [],
		key: (filePath: string) => filePath,
		indexes: { status: () => ({ ready: true }) },
		...(validator ? { indexValidators: { status: validator } } : {}),
		...(lazy ? { lazyIndexes: ['status'] } : {}),
	});
}

describe('persist functions test', () => {
	test('does not rewrite the cache when all collections are cache hits', async () => {
		await withFixture(async (fixture) => {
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
		});
	});

	test.each(['generator', 'schemaVersion', 'configHash'] as const)(
		'rebuilds the cache when %s does not match',
		async (field) => {
			await withFixture(async (fixture) => {
				const warn = vi.spyOn(consola, 'warn').mockImplementation(() => {});
				try {
					await createNoutious(fixture.config);

					const original = (await readCache(fixture)) as Record<string, unknown>;

					const corrupted = { ...original };

					switch (field) {
						case 'generator':
							corrupted.generator = 'invalid-generator';
							break;
						case 'schemaVersion':
							corrupted.schemaVersion = (original.schemaVersion as number) + 1;
							break;
						case 'configHash':
							corrupted.configHash = 'invalid-config-hash';
							break;
					}

					await writeCache(fixture, corrupted);

					await createNoutious(fixture.config);

					expect(warn).not.toHaveBeenCalled();

					const rebuilt = (await readCache(fixture)) as Record<string, unknown>;

					expect(rebuilt.generator).toBe(original.generator);
					expect(rebuilt.schemaVersion).toBe(original.schemaVersion);
					expect(rebuilt.configHash).toBe(original.configHash);
				} finally {
					warn.mockRestore();
				}
			});
		}
	);

	test.each(['entries', 'indexes', 'sources', 'version'] as const)(
		'rebuilds the cache when collection %s is invalid',
		async (field) => {
			await withFixture(async (fixture) => {
				await writeFile(
					join(fixture.baseDir, 'blog', 'posts', 'post.md'),
					'---\ntitle: Post\ndate: 2025-12-25 15:27:36\n---\n\nPost content\n'
				);

				await createNoutious(fixture.config);

				const original = await readCache(fixture);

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

				await writeCache(fixture, corrupted);

				await createNoutious(fixture.config);

				const rebuilt = await readCache(fixture);

				expect(rebuilt.collections.blog.entries.post.title).toBe('Post');
				expect(rebuilt.collections.blog.indexes.taxonomies).toEqual({
					categories: [],
					tags: [],
				});
				expect(rebuilt.collections.blog.sources).toEqual(original.collections.blog.sources);
				expect(rebuilt.collections.blog.version).toBe(original.collections.blog.version);
			});
		}
	);

	test('allows missing lazy indexes in persisted collections', async () => {
		await withFixture(async (fixture) => {
			const collection = defineCollection({
				name: 'custom',
				patterns: () => [],
				key: (filePath: string) => filePath,
				indexes: { lazy: () => ({ ready: true }) },
				lazyIndexes: ['lazy'],
			});
			await createNoutious({ ...fixture.config, collections: [collection] });

			const original = await readCache(fixture);

			expect(original.collections.custom.indexes.lazy).toBeUndefined();

			const oldTime = new Date('2020-01-01T00:00:00.000Z');
			await utimes(fixture.cachePath, oldTime, oldTime);

			const before = await stat(fixture.cachePath);

			await createNoutious({ ...fixture.config, collections: [collection] });

			const after = await stat(fixture.cachePath);

			expect(after.mtimeMs).toBe(before.mtimeMs);
		});
	});

	test('rebuilds the cache when blog taxonomies are invalid', async () => {
		await withFixture(async (fixture) => {
			await writeFile(
				join(fixture.baseDir, 'blog', 'posts', 'post.md'),
				'---\ntitle: Post\ndate: 2025-12-25 15:27:36\ncategories: Tech\ntags: TypeScript\n---\n\nPost content\n'
			);

			await createNoutious(fixture.config);

			const original = await readCache(fixture);

			const corrupted = structuredClone(original);
			corrupted.collections.blog.indexes.taxonomies = { categories: 123, tags: [] };

			await writeCache(fixture, corrupted);

			const noutious = await createNoutious(fixture.config);

			expect(await noutious.blog.queryCategories()).toEqual(['Tech']);
			expect(await noutious.blog.queryTags()).toEqual(['TypeScript']);

			const rebuilt = await readCache(fixture);

			expect(rebuilt.collections.blog.indexes.taxonomies).toEqual({
				categories: ['Tech'],
				tags: ['TypeScript'],
			});
		});
	});

	test('rebuilds the cache when docs navigation is invalid', async () => {
		await withFixture(async (fixture) => {
			await writeFile(
				join(fixture.baseDir, 'docs', 'guide.md'),
				'---\ntitle: Guide\n---\n\nGuide content\n'
			);

			await createNoutious(fixture.config);

			const original = await readCache(fixture);

			const corrupted = structuredClone(original);
			corrupted.collections.docs.indexes.navigation = { invalid: true };

			await writeCache(fixture, corrupted);

			const noutious = await createNoutious(fixture.config);

			expect(await noutious.docs.queryNavigation()).toEqual([
				{ title: 'Guide', path: 'guide' },
			]);

			const rebuilt = await readCache(fixture);

			expect(rebuilt.collections.docs.indexes.navigation).toEqual([
				{ title: 'Guide', path: 'guide' },
			]);
		});
	});

	test('uses cached custom indexes when their validators pass', async () => {
		await withFixture(async (fixture) => {
			const collection = makeIndexedCollection(
				(value) =>
					typeof value === 'object' &&
					value !== null &&
					'ready' in value &&
					value.ready === true
			);
			await createNoutious({ ...fixture.config, collections: [collection] });

			const oldTime = new Date('2020-01-01T00:00:00.000Z');
			await utimes(fixture.cachePath, oldTime, oldTime);

			const before = await stat(fixture.cachePath);

			await createNoutious({ ...fixture.config, collections: [collection] });

			const after = await stat(fixture.cachePath);

			expect(after.mtimeMs).toBe(before.mtimeMs);
		});
	});

	test.each([
		['validator rejects the value', { ready: false }],
		['index value is null', null],
	] as const)('rebuilds custom indexes when %s', async (_description, value) => {
		await withFixture(async (fixture) => {
			const collection = makeIndexedCollection(
				(value) =>
					typeof value === 'object' &&
					value !== null &&
					'ready' in value &&
					value.ready === true
			);
			await createNoutious({ ...fixture.config, collections: [collection] });

			const corrupted = await readCache(fixture);
			corrupted.collections.custom.indexes.status = value;

			await writeCache(fixture, corrupted);

			await createNoutious({ ...fixture.config, collections: [collection] });

			const rebuilt = await readCache(fixture);

			expect(rebuilt.collections.custom.indexes.status).toEqual({ ready: true });
		});
	});

	test('rebuilds custom collections with non-lazy indexes without validators', async () => {
		await withFixture(async (fixture) => {
			const collection = makeIndexedCollection();
			await createNoutious({ ...fixture.config, collections: [collection] });

			const oldTime = new Date('2020-01-01T00:00:00.000Z');
			await utimes(fixture.cachePath, oldTime, oldTime);

			const before = await stat(fixture.cachePath);

			await createNoutious({ ...fixture.config, collections: [collection] });

			const after = await stat(fixture.cachePath);

			expect(after.mtimeMs).toBeGreaterThan(before.mtimeMs);
		});
	});

	test('rebuilds cached lazy indexes without validators', async () => {
		await withFixture(async (fixture) => {
			const collection = makeIndexedCollection(undefined, true);
			await createNoutious({ ...fixture.config, collections: [collection] });

			const corrupted = await readCache(fixture);
			corrupted.collections.custom.indexes.status = { ready: true };

			await writeCache(fixture, corrupted);

			await createNoutious({ ...fixture.config, collections: [collection] });

			const rebuilt = await readCache(fixture);

			expect(rebuilt.collections.custom.indexes.status).toBeUndefined();
		});
	});

	test('rebuilds custom indexes when their cached values are invalid', async () => {
		await withFixture(async (fixture) => {
			await mkdir(join(fixture.baseDir, 'notes'), { recursive: true });

			await writeFile(
				join(fixture.baseDir, 'notes', 'alpha.md'),
				'---\ntitle: Alpha\nstatus: published\n---\n\nAlpha body\n'
			);

			const notes = defineCollection({
				name: 'notes',
				patterns: (config) => [`${config.baseDir}/notes/**/*.md`],
				key: (filePath: string) => filePath.split('/').pop()!.replace(/\.md$/, ''),
				indexes: {
					byStatus: (entries) => {
						const result: Record<string, string[]> = {};

						for (const [key, entry] of Object.entries(entries)) {
							const status = String(entry.frontmatter.status);
							(result[status] ??= []).push(key);
						}

						return result;
					},
				},
				indexValidators: {
					byStatus: (value) =>
						typeof value === 'object' &&
						value !== null &&
						!Array.isArray(value) &&
						Object.values(value).every(
							(items) =>
								Array.isArray(items) &&
								items.every((item) => typeof item === 'string')
						),
				},
			});

			const config = { ...fixture.config, collections: [notes] };

			await createNoutious(config);

			const original = await readCache(fixture);
			const corrupted = structuredClone(original);

			corrupted.collections.notes.indexes.byStatus = { published: 'invalid' };

			await writeCache(fixture, corrupted);

			const noutious = await createNoutious(config);

			expect(await noutious.index('notes', 'byStatus')).toEqual({ published: ['alpha'] });

			const rebuilt = await readCache(fixture);

			expect(rebuilt.collections.notes.indexes.byStatus).toEqual({ published: ['alpha'] });
		});
	});

	test('rebuilds custom indexes when their validators throw', async () => {
		await withFixture(async (fixture) => {
			await mkdir(join(fixture.baseDir, 'notes'), { recursive: true });
			await writeFile(
				join(fixture.baseDir, 'notes', 'alpha.md'),
				'---\ntitle: Alpha\nstatus: published\n---\n\nAlpha body\n'
			);

			const notes = defineCollection({
				name: 'notes',
				patterns: (config) => [`${config.baseDir}/notes/**/*.md`],
				key: (filePath: string) => filePath.split('/').pop()!.replace(/\.md$/, ''),
				indexes: { byStatus: (entries) => ({ published: Object.keys(entries) }) },
				indexValidators: {
					byStatus: () => {
						throw new Error('Validator failed');
					},
				},
			});

			const config = { ...fixture.config, collections: [notes] };

			await createNoutious(config);

			const original = await readCache(fixture);

			// Force the next initialization to validate the cached index.
			original.collections.notes.indexes.byStatus = { published: ['alpha'] };
			await writeCache(fixture, original);

			const noutious = await createNoutious(config);

			expect(await noutious.index('notes', 'byStatus')).toEqual({ published: ['alpha'] });

			const rebuilt = await readCache(fixture);
			expect(rebuilt.collections.notes.indexes.byStatus).toEqual({ published: ['alpha'] });
		});
	});

	test('rebuilds the cache when custom index results change', async () => {
		await withFixture(async (fixture) => {
			await mkdir(join(fixture.baseDir, 'notes'), { recursive: true });
			await writeFile(
				join(fixture.baseDir, 'notes', 'alpha.md'),
				'---\ntitle: Alpha\nstatus: published\n---\n\nAlpha body\n'
			);

			const createNotes = (indexValue: string) =>
				defineCollection({
					name: 'notes',
					patterns: (config) => [`${config.baseDir}/notes/**/*.md`],
					key: (filePath: string) => filePath.split('/').pop()!.replace(/\.md$/, ''),
					indexes: { byStatus: () => ({ result: indexValue }) },
					indexValidators: {
						byStatus: (value) =>
							typeof value === 'object' &&
							value !== null &&
							!Array.isArray(value) &&
							typeof (value as Record<string, unknown>).result === 'string',
					},
				});

			const firstConfig = { ...fixture.config, collections: [createNotes('old')] };

			await createNoutious(firstConfig);

			const original = await readCache(fixture);

			expect(original.collections.notes.indexes.byStatus).toEqual({ result: 'old' });

			const secondConfig = { ...fixture.config, collections: [createNotes('new')] };

			const noutious = await createNoutious(secondConfig);

			expect(await noutious.index('notes', 'byStatus')).toEqual({ result: 'new' });

			const rebuilt = await readCache(fixture);

			expect(rebuilt.collections.notes.indexes.byStatus).toEqual({ result: 'new' });
		});
	});

	test('does not fail when cache data contains BigInt values', async () => {
		await withFixture(async (fixture) => {
			await mkdir(join(fixture.baseDir, 'notes'), { recursive: true });

			const notes = defineCollection({
				name: 'notes',
				patterns: () => [],
				key: (filePath: string) => filePath,
				indexes: { value: () => 1n },
				indexValidators: { value: () => true },
			});

			const config = { ...fixture.config, collections: [notes] };

			const noutious = await createNoutious(config);

			expect(await noutious.index('notes', 'value')).toBe(1n);
			await expect(readFile(fixture.cachePath, 'utf-8')).rejects.toThrow();
		});
	});

	test('does not fail when cache data contains circular references', async () => {
		await withFixture(async (fixture) => {
			await mkdir(join(fixture.baseDir, 'notes'), { recursive: true });

			const circular: Record<string, unknown> = {};
			circular.self = circular;

			const notes = defineCollection({
				name: 'notes',
				patterns: () => [],
				key: (filePath: string) => filePath,
				indexes: { value: () => circular },
				indexValidators: { value: () => true },
			});

			const config = { ...fixture.config, collections: [notes] };

			const noutious = await createNoutious(config);

			expect(await noutious.index('notes', 'value')).toBe(circular);
			await expect(readFile(fixture.cachePath, 'utf-8')).rejects.toThrow();
		});
	});

	test('warns when a cached collection contains invalid indexes', async () => {
		await withFixture(async (fixture) => {
			const warn = vi.spyOn(consola, 'warn').mockImplementation(() => {});
			const collection = makeIndexedCollection(
				(value) =>
					typeof value === 'object' &&
					value !== null &&
					'ready' in value &&
					value.ready === true
			);
			try {
				const config = { ...fixture.config, collections: [collection] };

				// Generate the initial cache.
				await createNoutious(config);

				// Corrupt the cached index.
				const corrupted = await readCache(fixture);
				corrupted.collections.custom.indexes.status = { ready: false };

				await writeCache(fixture, corrupted);

				// Reinitialize and verify that the invalid collection is rebuilt.
				const noutious = await createNoutious(config);

				expect(await noutious.index('custom', 'status')).toEqual({ ready: true });

				expect(warn).toHaveBeenCalledWith(
					'[Noutious] Invalid cached collection "custom". Rebuilding cache.'
				);

				const rebuilt = await readCache(fixture);

				expect(rebuilt.collections.custom.indexes.status).toEqual({ ready: true });
			} finally {
				warn.mockRestore();
			}
		});
	});

	test.each([
		['invalid JSON', '{ invalid json'],
		['invalid top-level structure', JSON.stringify({ collections: [] })],
	])('warns when cache contains %s', async (_description, content) => {
		await withFixture(async (fixture) => {
			const warn = vi.spyOn(consola, 'warn').mockImplementation(() => {});
			try {
				await writeFile(fixture.cachePath, content);

				await createNoutious(fixture.config);

				expect(warn).toHaveBeenCalled();
				expect(warn.mock.calls[0][0]).toContain('[Noutious]');
				expect(warn.mock.calls[0][0]).toContain('Rebuilding cache.');
			} finally {
				warn.mockRestore();
			}
		});
	});
});
