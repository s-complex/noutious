import { stat } from 'node:fs/promises';
import { glob } from 'tinyglobby';

function normalizeSlashes(p: string): string {
	return p.replace(/\\/g, '/');
}

export async function scan(patterns: string[], baseDir?: string): Promise<string[]> {
	if (baseDir !== undefined) {
		let dirStat;
		try {
			dirStat = await stat(baseDir);
		} catch {
			throw new Error(`baseDir "${baseDir}" does not exist or is not accessible`);
		}
		if (!dirStat.isDirectory()) {
			throw new Error(`baseDir "${baseDir}" is not a directory`);
		}

		const normalizedBase = normalizeSlashes(baseDir).replace(/\/+$/, '');
		const relativePatterns = patterns.map((pattern) => {
			const normalizedPattern = normalizeSlashes(pattern);
			if (normalizedPattern.startsWith(`${normalizedBase}/`)) {
				return normalizedPattern.slice(normalizedBase.length + 1);
			}
			return normalizedPattern;
		});

		return await glob(relativePatterns, { cwd: baseDir, absolute: true });
	}

	return await glob(patterns.map(normalizeSlashes), { absolute: true });
}
