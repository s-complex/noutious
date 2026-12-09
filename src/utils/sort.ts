function getNestedValue(obj: any, path: string): any {
	return path.split('.').reduce((acc, key) => acc?.[key], obj);
}

export type EntryComparator<T> = (a: T, b: T) => number;

export function filterAndSortEntries<T extends Record<string, any>>(
	entries: [string, T][],
	includes: Record<string, any> = {},
	sort?: EntryComparator<T>
): [string, T][] {
	const filtered = entries.filter(([, entry]) => {
		for (const [key, expected] of Object.entries(includes)) {
			const value = getNestedValue(entry, key);

			if (Array.isArray(value)) {
				if (!value.includes(expected)) return false;
			} else {
				if (value !== expected) return false;
			}
		}

		return true;
	});

	if (sort) {
		filtered.sort(([, a], [, b]) => sort(a, b));
	}

	return filtered;
}
