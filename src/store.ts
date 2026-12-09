import type { CollectionDef, Data, Entry, MaterializedCollection, NoutiousConfig } from './types';
import { resolve } from './data';

export interface CollectionRuntime<T extends Entry = Entry> {
	def: CollectionDef<T>;
	data: MaterializedCollection<T>;
	config: NoutiousConfig;
	pending: Map<string, Promise<unknown>>;
}

export async function createRuntime<T extends Entry>(
	def: CollectionDef<T>,
	config: NoutiousConfig,
	persisted: Data | undefined
): Promise<CollectionRuntime<T>> {
	return { def, data: await resolve(def, config, persisted), config, pending: new Map() };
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

export function getIndex<T>(runtime: CollectionRuntime, name: string): Promise<T> {
	if (Object.prototype.hasOwnProperty.call(runtime.data.indexes, name)) {
		return Promise.resolve(runtime.data.indexes[name] as T);
	}

	const pending = runtime.pending.get(name);

	if (pending) {
		return pending as Promise<T>;
	}

	const provider =
		runtime.def.indexes && Object.prototype.hasOwnProperty.call(runtime.def.indexes, name)
			? runtime.def.indexes[name]
			: undefined;

	if (!provider) {
		return Promise.reject(new Error(`Collection "${runtime.def.name}" has no index "${name}"`));
	}

	const promise = (async () => {
		const value = await provider(runtime.data.entries, runtime.config);

		runtime.data.indexes[name] = value;

		return value;
	})();

	runtime.pending.set(name, promise);

	return promise.finally(() => runtime.pending.delete(name)) as Promise<T>;
}
