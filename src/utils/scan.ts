import { escapePath, glob } from 'tinyglobby';
import { isAbsolute, relative, resolve } from 'pathe';

const GLOB_SEGMENT = /[*?[\]{}]|[!+@?*]\(/;

function escapePattern(pattern: string, root: string): string {
	const isNegative = pattern.startsWith('!');
	const patternBody = isNegative ? pattern.slice(1) : pattern;
	const absolutePattern = resolve(patternBody);
	const relativePattern = relative(root, absolutePattern);

	if (
		relativePattern === '..' ||
		relativePattern.startsWith('../') ||
		isAbsolute(relativePattern)
	) {
		return pattern;
	}

	const escapedRoot = escapePath(root).replace(/\/+$/, '') || '/';
	const escapedSegments = relativePattern
		.split('/')
		.map((segment) => (GLOB_SEGMENT.test(segment) ? segment : escapePath(segment)));

	const escapedPath =
		relativePattern === ''
			? escapedRoot
			: `${escapedRoot}${escapedRoot.endsWith('/') ? '' : '/'}${escapedSegments.join('/')}`;

	return `${isNegative ? '!' : ''}${escapedPath}`;
}

export async function scan(patterns: string[], baseDir?: string): Promise<string[]> {
	const escapedPatterns = baseDir
		? (() => {
				const root = resolve(baseDir);
				return patterns.map((pattern) => escapePattern(pattern, root));
			})()
		: patterns;

	return await glob(escapedPatterns, { absolute: true });
}
