export type NotFoundReason = 'missing' | 'filter-mismatch';

export class NotFoundError extends Error {
	readonly collection: string;
	readonly key: string;
	readonly baseDir?: string;
	readonly reason: NotFoundReason;

	constructor(
		collection: string,
		key: string,
		baseDir?: string,
		reason: NotFoundReason = 'missing'
	) {
		super(
			`Entry "${key}" not found in collection "${collection}"` +
				(reason === 'filter-mismatch' ? ' (does not match filters)' : '') +
				(baseDir ? ` (baseDir: ${baseDir})` : '')
		);

		this.name = 'NotFoundError';
		this.collection = collection;
		this.key = key;
		this.baseDir = baseDir;
		this.reason = reason;
	}
}
