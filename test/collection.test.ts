import { describe, expect, test } from 'vitest';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, parse, relative, resolve } from 'pathe';
import { createNoutious, defineCollection, NotFoundError } from '../src/index';
import type { Entry, NoutiousConfig } from '../src/types';
import { createFieldSorter } from '../src/utils/sort';

const baseConfig: Partial<NoutiousConfig> = {
	baseDir: './test/fixture',
	persist: false,
	raw: false,
	timeZone: 'Asia/Shanghai',
};

async function withNotesFixture<T>(
	prefix: string,
	callback: (baseDir: string) => Promise<T>,
	parentDir = tmpdir()
): Promise<T> {
	const baseDir = await mkdtemp(join(parentDir, prefix));

	try {
		await mkdir(join(baseDir, 'notes'), { recursive: true });
		await writeFile(
			join(baseDir, 'notes', 'alpha.md'),
			'---\ntitle: Alpha\n---\n\nAlpha body\n'
		);

		return await callback(baseDir);
	} finally {
		await rm(baseDir, { recursive: true, force: true });
	}
}

function makeNotes(options: { extraSources?: (config: NoutiousConfig) => string[] } = {}) {
	return defineCollection<Entry>({
		name: 'notes',
		patterns: (config: NoutiousConfig) => [`${config.baseDir}/notes/**/*.md`],
		...(options.extraSources ? { extraSources: options.extraSources } : {}),
		key: (absPath: string) => parse(absPath).name,
		indexes: {
			byStatus: (entries) => {
				const result: Record<string, string[]> = {};

				for (const [key, entry] of Object.entries(entries)) {
					const status = entry.frontmatter.status as string;
					(result[status] ??= []).push(key);
				}

				return result;
			},
		},
		lazyIndexes: ['byStatus'],
	});
}

describe('custom collections', () => {
	test('queries, sorts and limits entries', async () => {
		const noutious = await createNoutious({ ...baseConfig, collections: [makeNotes()] });

		const published = await noutious.query('notes', {
			where: { 'frontmatter.status': 'published' },
		});
		expect(Object.keys(published).sort()).toEqual(['alpha', 'gamma']);

		const tech = await noutious.query('notes', { where: { 'frontmatter.tags': 'tech' } });
		expect(Object.keys(tech)).toEqual(['alpha']);

		const sorted = await noutious.query('notes', { sort: { 'frontmatter.order': -1 } });
		expect(Object.keys(sorted)).toEqual(['gamma', 'alpha', 'beta']);

		const limited = await noutious.query('notes', { limit: 1 });
		expect(Object.keys(limited)).toHaveLength(1);
	});

	test('returns one entry and falls back to the file name', async () => {
		const noutious = await createNoutious({ ...baseConfig, collections: [makeNotes()] });

		const entry = await noutious.queryEntry('notes', 'gamma');
		expect(entry.title).toBe('gamma');
		expect(entry.content).toContain('Gamma body');

		await expect(noutious.queryEntry('notes', 'missing')).rejects.toThrow(NotFoundError);
	});

	test('builds lazy indexes once', async () => {
		let builds = 0;
		const notes = makeNotes();

		notes.indexes!.byStatus = (entries) => {
			builds += 1;
			return Object.keys(entries);
		};

		const noutious = await createNoutious({ ...baseConfig, collections: [notes] });
		expect(builds).toBe(0);

		const first = await noutious.index('notes', 'byStatus');
		const second = await noutious.index('notes', 'byStatus');

		expect(second).toBe(first);
		expect(builds).toBe(1);
	});

	test('rejects duplicate collection names', async () => {
		await expect(
			createNoutious({ ...baseConfig, collections: [makeNotes(), makeNotes()] })
		).rejects.toThrow('Duplicate collection "notes"');

		await expect(
			createNoutious({ ...baseConfig, collections: [{ ...makeNotes(), name: 'blog' }] })
		).rejects.toThrow('Duplicate collection "blog"');
	});

	test('validates lazy index names', () => {
		expect(() =>
			defineCollection<Entry>({
				name: 'invalid',
				patterns: () => [],
				key: () => '',
				lazyIndexes: ['missing'],
			})
		).toThrow('marks unknown index "missing" as lazy');
	});

	test('rejects unknown collections and indexes', async () => {
		const noutious = await createNoutious({ ...baseConfig, collections: [makeNotes()] });

		await expect(noutious.query('missing')).rejects.toThrow('Unknown collection "missing"');
		await expect(noutious.index('notes', 'missing')).rejects.toThrow(
			'Collection "notes" has no index "missing"'
		);
	});

	test('does not resolve prototype members as entries or indexes', async () => {
		const noutious = await createNoutious({ ...baseConfig, collections: [makeNotes()] });

		await expect(noutious.queryEntry('notes', 'toString')).rejects.toThrow(NotFoundError);
		await expect(noutious.docs.queryPage('toString')).rejects.toThrow(NotFoundError);
		await expect(noutious.index('notes', 'constructor')).rejects.toThrow(
			'Collection "notes" has no index "constructor"'
		);
	});

	test('does not match inherited properties in where', async () => {
		const noutious = await createNoutious({ ...baseConfig, collections: [makeNotes()] });

		const result = await noutious.query('notes', { where: { 'constructor.name': 'Object' } });

		expect(result).toEqual({});
	});

	test('does not sort by inherited properties', () => {
		const first = Object.create({ order: 1 }) as Record<string, any>;
		const second = Object.create({ order: 2 }) as Record<string, any>;

		const sorter = createFieldSorter({ order: 1 });

		expect(sorter(first, second)).toBe(0);
	});

	test('rejects duplicate entry keys', async () => {
		const baseDir = await mkdtemp(join(tmpdir(), 'noutious-duplicate-'));

		try {
			await mkdir(join(baseDir, 'notes', 'a'), { recursive: true });
			await mkdir(join(baseDir, 'notes', 'b'), { recursive: true });
			await writeFile(join(baseDir, 'notes', 'a', 'same.md'), '---\ntitle: A\n---\n');
			await writeFile(join(baseDir, 'notes', 'b', 'same.md'), '---\ntitle: B\n---\n');

			const notes = defineCollection<Entry>({
				name: 'notes',
				patterns: (config: NoutiousConfig) => [`${config.baseDir}/notes/**/*.md`],
				key: (absPath: string) => parse(absPath).name,
			});

			await expect(
				createNoutious({
					baseDir,
					persist: false,
					raw: false,
					timeZone: 'Asia/Shanghai',
					collections: [notes],
				})
			).rejects.toThrow('Duplicate key "same"');
		} finally {
			await rm(baseDir, { recursive: true, force: true });
		}
	});

	test('persists custom collections', async () => {
		const baseDir = await mkdtemp(join(tmpdir(), 'noutious-collection-'));

		try {
			await mkdir(join(baseDir, 'notes'), { recursive: true });
			await writeFile(
				join(baseDir, 'notes', 'alpha.md'),
				'---\ntitle: Alpha\nstatus: published\n---\n\nAlpha body\n'
			);

			const notes = defineCollection<Entry>({
				name: 'notes',
				patterns: (config: NoutiousConfig) => [`${config.baseDir}/notes/**/*.md`],
				key: (absPath: string) => parse(absPath).name,
			});

			await createNoutious({
				baseDir,
				persist: true,
				raw: false,
				timeZone: 'Asia/Shanghai',
				collections: [notes],
			});

			const data = JSON.parse(await readFile(join(baseDir, 'data.json'), 'utf-8'));
			expect(data.collections.notes.entries.alpha.title).toBe('Alpha');
			expect(
				data.collections.notes.sources.every(
					(source: { path: string }) => !source.path.startsWith('/')
				)
			).toBe(true);
		} finally {
			await rm(baseDir, { recursive: true, force: true });
		}
	});

	test('rejects validators for unknown indexes', () => {
		expect(() =>
			defineCollection<Entry>({
				name: 'invalid',
				patterns: () => [],
				key: () => '',
				indexValidators: { missing: () => true },
			})
		).toThrow('defines a validator for unknown index "missing"');
	});

	test('rejects invalid index validators', () => {
		expect(() =>
			defineCollection<Entry>({
				name: 'invalid',
				patterns: () => [],
				key: () => '',
				indexes: { status: () => [] },
				indexValidators: { status: null } as any,
			})
		).toThrow('requires a valid validator for index "status"');
	});

	test('supports dot paths through primitive values', async () => {
		const noutious = await createNoutious({ ...baseConfig, collections: [makeNotes()] });

		const result = await noutious.query('notes', { where: { 'title.length': 5 } });

		expect(Object.keys(result).length).toBeGreaterThan(0);
	});

	test('does not read inherited properties from primitive values', async () => {
		const noutious = await createNoutious({ ...baseConfig, collections: [makeNotes()] });

		const result = await noutious.query('notes', {
			where: { 'title.constructor.name': 'String' },
		});

		expect(result).toEqual({});
	});

	describe('path handling', () => {
		test('scans files when baseDir contains glob characters', async () => {
			const baseDir = await mkdtemp(join(tmpdir(), 'noutious-(1)-'));

			try {
				await mkdir(join(baseDir, 'notes'), { recursive: true });
				await writeFile(
					join(baseDir, 'notes', 'alpha.md'),
					'---\ntitle: Alpha\n---\n\nAlpha body\n'
				);

				const notes = defineCollection<Entry>({
					name: 'notes',
					patterns: (config: NoutiousConfig) => [`${config.baseDir}/notes/**/*.md`],
					key: (absPath: string) => parse(absPath).name,
				});

				const noutious = await createNoutious({
					baseDir,
					persist: false,
					raw: false,
					timeZone: 'Asia/Shanghai',
					collections: [notes],
				});

				const result = await noutious.query('notes');

				expect(Object.keys(result)).toEqual(['alpha']);
			} finally {
				await rm(baseDir, { recursive: true, force: true });
			}
		});

		test('scans extra sources when nested paths contain glob characters', async () => {
			await withNotesFixture('noutious-(1)-', async (baseDir) => {
				await mkdir(join(baseDir, 'meta-(x)'), { recursive: true });
				await writeFile(join(baseDir, 'meta-(x)', 'index.json'), '{}');

				const notes = makeNotes({
					extraSources: (config) => [`${config.baseDir}/meta-(x)/**/*.json`],
				});

				await createNoutious({
					baseDir,
					persist: true,
					raw: false,
					timeZone: 'Asia/Shanghai',
					collections: [notes],
				});

				const data = JSON.parse(await readFile(join(baseDir, 'data.json'), 'utf-8'));
				const sources = data.collections.notes.sources as Array<{ path: string }>;

				expect(sources.map((source) => source.path)).toContain('meta-(x)/index.json');
			});
		});

		test('scans files when baseDir has a trailing separator', async () => {
			const baseDir = await mkdtemp(join(tmpdir(), 'noutious-trailing-'));

			try {
				await mkdir(join(baseDir, 'notes'), { recursive: true });
				await writeFile(
					join(baseDir, 'notes', 'alpha.md'),
					'---\ntitle: Alpha\n---\n\nAlpha body\n'
				);

				const notes = defineCollection<Entry>({
					name: 'notes',
					patterns: (config: NoutiousConfig) => [`${config.baseDir}/notes/**/*.md`],
					key: (absPath: string) => parse(absPath).name,
				});

				const noutious = await createNoutious({
					baseDir: `${baseDir}/`,
					persist: false,
					raw: false,
					timeZone: 'Asia/Shanghai',
					collections: [notes],
				});

				const result = await noutious.query('notes');

				expect(Object.keys(result)).toEqual(['alpha']);
			} finally {
				await rm(baseDir, { recursive: true, force: true });
			}
		});

		test('preserves patterns outside baseDir', async () => {
			const baseDir = await mkdtemp(join(tmpdir(), 'noutious-root-'));
			const externalDir = await mkdtemp(join(tmpdir(), 'noutious-external-'));

			try {
				await mkdir(join(externalDir, 'notes'), { recursive: true });
				await writeFile(
					join(externalDir, 'notes', 'alpha.md'),
					'---\ntitle: Alpha\n---\n\nAlpha body\n'
				);

				const notes = defineCollection<Entry>({
					name: 'notes',
					patterns: () => [`${externalDir}/notes/**/*.md`],
					key: (absPath: string) => parse(absPath).name,
				});

				const noutious = await createNoutious({
					baseDir,
					persist: false,
					raw: false,
					timeZone: 'Asia/Shanghai',
					collections: [notes],
				});

				const result = await noutious.query('notes');

				expect(Object.keys(result)).toEqual(['alpha']);
			} finally {
				await Promise.all([
					rm(baseDir, { recursive: true, force: true }),
					rm(externalDir, { recursive: true, force: true }),
				]);
			}
		});

		test('scans files when baseDir and pattern use different path forms', async () => {
			const baseDir = await mkdtemp(join(tmpdir(), 'noutious-path-'));

			try {
				await mkdir(join(baseDir, 'notes'), { recursive: true });
				await writeFile(
					join(baseDir, 'notes', 'alpha.md'),
					'---\ntitle: Alpha\n---\n\nAlpha body\n'
				);

				const notes = defineCollection<Entry>({
					name: 'notes',
					patterns: (config: NoutiousConfig) => [
						`${resolve(config.baseDir)}/notes/**/*.md`,
					],
					key: (absPath: string) => parse(absPath).name,
				});

				const noutious = await createNoutious({
					baseDir: `./${relative(process.cwd(), baseDir)}`,
					persist: false,
					raw: false,
					timeZone: 'Asia/Shanghai',
					collections: [notes],
				});

				const result = await noutious.query('notes');

				expect(Object.keys(result)).toEqual(['alpha']);
			} finally {
				await rm(baseDir, { recursive: true, force: true });
			}
		});
		test('scans files when relative baseDir contains glob characters', async () => {
			await withNotesFixture(
				'noutious-(1)-',
				async (absoluteBaseDir) => {
					const baseDir = `./${relative(process.cwd(), absoluteBaseDir)}`;

					const noutious = await createNoutious({
						baseDir,
						persist: false,
						raw: false,
						timeZone: 'Asia/Shanghai',
						collections: [makeNotes()],
					});

					const result = await noutious.query('notes');

					expect(Object.keys(result)).toEqual(['alpha']);
				},
				process.cwd()
			);
		});
	});
});
