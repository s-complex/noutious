import { escapePath, glob } from 'tinyglobby';
import { resolve, normalize } from 'pathe';

function escapeBaseDir(pattern: string, baseDir: string): string {
	const negative = pattern.startsWith('!');
	const value = negative ? pattern.slice(1) : pattern;

	const root = resolve(baseDir);
	const normalizedPattern = normalize(value);
	const prefix = `${root}/`;

	if (!normalizedPattern.startsWith(prefix)) {
		return pattern;
	}

	return `${negative ? '!' : ''}${escapePath(root)}${normalizedPattern.slice(root.length)}`;
}

export async function scan(patterns: string[], baseDir?: string): Promise<string[]> {
	const escapedPatterns = baseDir
		? patterns.map((pattern) => escapeBaseDir(pattern, baseDir))
		: patterns;

	return await glob(escapedPatterns, { absolute: true });
}
