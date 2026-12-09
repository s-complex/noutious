export class NotFoundError extends Error {
	readonly collection: string;
	readonly key: string;
	readonly baseDir?: string;

	constructor(collection: string, key: string, baseDir?: string) {
		super(
			`Entry "${key}" not found in collection "${collection}"` +
				(baseDir ? ` (baseDir: ${baseDir})` : '')
		);
		this.name = 'NotFoundError';
		this.collection = collection;
		this.key = key;
		this.baseDir = baseDir;
	}
}
