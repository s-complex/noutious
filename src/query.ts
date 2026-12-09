import type { DocNavigationItem, Surrounding } from './types';

export interface SurroundingOptions {
	reverse?: boolean;
}

export function createSurroundings<T extends { title: string }>(
	orderedKeys: string[],
	key: string,
	entries: Record<string, T>,
	options: SurroundingOptions = {}
): { prev?: Surrounding; next?: Surrounding } {
	const index = orderedKeys.indexOf(key);

	if (index === -1) {
		return {};
	}

	const { reverse = false } = options;

	const toSurrounding = (entryKey?: string): Surrounding | undefined =>
		entryKey ? { key: entryKey, title: entries[entryKey].title } : undefined;

	return {
		prev: toSurrounding(orderedKeys[reverse ? index + 1 : index - 1]),
		next: toSurrounding(orderedKeys[reverse ? index - 1 : index + 1]),
	};
}

export function collectNavigationKeys(
	items: DocNavigationItem[],
	pages: Record<string, unknown>
): string[] {
	const keys: string[] = [];

	function walk(nodes: DocNavigationItem[]): void {
		for (const node of nodes) {
			if (node.path && pages[node.path]) {
				keys.push(node.path);
			}

			if (node.children) {
				walk(node.children);
			}
		}
	}

	walk(items);

	return keys;
}
