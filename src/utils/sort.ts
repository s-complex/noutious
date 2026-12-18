function getNestedValue(obj: unknown, path: string): any {
	return path.split('.').reduce<any>((value, key) => {
		if (value === null || value === undefined) {
			return undefined;
		}

		const target = Object(value);

		if (!Object.hasOwn(target, key)) {
			return undefined;
		}

		return target[key];
	}, obj);
}

export type EntryComparator<T> = (a: T, b: T) => number;

export function createFieldSorter<T extends Record<string, any>>(
	sort: Record<string, 1 | -1>
): EntryComparator<T> {
	const fields = Object.entries(sort);

	return (a, b) => {
		for (const [path, direction] of fields) {
			const left = getNestedValue(a, path);
			const right = getNestedValue(b, path);

			if (left === right) {
				continue;
			}

			if (left === undefined || left === null) {
				return 1;
			}

			if (right === undefined || right === null) {
				return -1;
			}

			const comparison = left < right ? -1 : left > right ? 1 : 0;

			if (comparison !== 0) {
				return direction === 1 ? comparison : -comparison;
			}
		}

		return 0;
	};
}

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
