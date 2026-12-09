import { load, FAILSAFE_SCHEMA } from 'js-yaml';
import type { NoutiousConfig } from '../types';

interface FrontMatterResult<T = any> {
	attributes: T;
	excerpt: string;
	body: string;
}

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

export function fmParser<T = any>(content: string, config: NoutiousConfig): FrontMatterResult<T> {
	let attributes = {} as T;
	let body = content;

	const isMatch = content.match(FRONTMATTER_RE);

	if (isMatch) {
		attributes = (load(isMatch[1], { schema: FAILSAFE_SCHEMA }) as T) || ({} as T);
		body = content.slice(isMatch[0].length);
	}

	const markerIndex = body.indexOf(config.excerpt);

	if (markerIndex === -1) {
		return { attributes, excerpt: body.trim(), body };
	}

	const excerpt = body.slice(0, markerIndex);
	const rest = body.slice(markerIndex + config.excerpt.length);

	return { attributes, excerpt: excerpt.trim(), body: excerpt + rest };
}
