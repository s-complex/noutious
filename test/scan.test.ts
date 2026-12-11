import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createNoutious } from '../src/index.ts';

describe('scan with baseDir edge cases', () => {
	it('scans files when baseDir contains glob metacharacters like (1)', async () => {
		const rootDir = await mkdtemp(join(tmpdir(), 'noutious-glob-'));
		const baseDir = join(rootDir, 'proj(1)', 'site');
		try {
			await mkdir(join(baseDir, 'blog', 'posts'), { recursive: true });
			await writeFile(
				join(baseDir, 'blog', 'posts', 'hello.md'),
				'---\ntitle: Hello\ndate: 2026-01-01 00:00:00\n---\nBody\n',
				'utf-8'
			);

			const noutious = await createNoutious({ baseDir });
			const posts = await noutious.blog.queryPosts();
			expect(Object.keys(posts)).toEqual(['hello']);
		} finally {
			await rm(rootDir, { recursive: true, force: true });
		}
	});

	it('throws an explicit error when baseDir does not exist', async () => {
		const missingDir = join(tmpdir(), 'noutious-missing-dir-12345');
		await expect(createNoutious({ baseDir: missingDir })).rejects.toThrow(
			/does not exist or is not accessible/
		);
	});
});
