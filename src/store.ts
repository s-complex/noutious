import type { CollectionDef, Data, Entry, MaterializedCollection, NoutiousConfig } from './types';
import { resolve } from './data';

export interface CollectionRuntime<T extends Entry = Entry> {
	def: CollectionDef<T>;
	data: MaterializedCollection<T>;
	config: NoutiousConfig;
	pending: Map<string, Promise<unknown>>;
	cacheHit: boolean;
}

export async function createRuntime<T extends Entry>(
	def: CollectionDef<T>,
	config: NoutiousConfig,
	persisted: Data | undefined
): Promise<CollectionRuntime<T>> {
	const resolved = await resolve(def, config, persisted);

	return { def, data: resolved.data, config, pending: new Map(), cacheHit: resolved.cacheHit };
}

export function getRuntime<T extends Entry>(
	runtimes: Map<string, CollectionRuntime>,
	name: string
): CollectionRuntime<T> {
	const runtime = runtimes.get(name);

	if (!runtime) {
		throw new Error(`Unknown collection "${name}"`);
	}

	return runtime as CollectionRuntime<T>;
}

export async function getIndex(runtime: CollectionRuntime, name: string): Promise<unknown> {
	if (Object.prototype.hasOwnProperty.call(runtime.data.indexes, name)) {
		return runtime.data.indexes[name];
	}

	const pending = runtime.pending.get(name);

	if (pending) {
		return pending;
	}

	const provider =
		runtime.def.indexes && Object.prototype.hasOwnProperty.call(runtime.def.indexes, name)
			? runtime.def.indexes[name]
			: undefined;

	if (!provider) {
		throw new Error(`Collection "${runtime.def.name}" has no index "${name}"`);
	}

	const promise = (async () => {
		const value = await provider(runtime.data.entries, runtime.config);

		runtime.data.indexes[name] = value;

		return value;
	})();

	runtime.pending.set(name, promise);

	try {
		return await promise;
	} finally {
		runtime.pending.delete(name);
	}
}
