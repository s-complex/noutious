import type { Doc, DocNavigationItem, DocsNavigationConfig } from '../types';
import { readFile } from 'node:fs/promises';
import { load } from 'js-yaml';
import { join } from 'pathe';

export interface DocsTreeNode {
	name: string;
	pageKey?: string;
	title?: string;
	order?: number;
	children: Map<string, DocsTreeNode>;
}

function getNodeOrder(node: DocsTreeNode, pages: Record<string, Doc>): number {
	if (node.order !== undefined) {
		return node.order;
	}

	if (node.pageKey) {
		const pageOrder = pages[node.pageKey].order;

		if (pageOrder !== undefined) {
			return pageOrder;
		}
	}

	const orders: number[] = [];

	for (const child of node.children.values()) {
		const order = getNodeOrder(child, pages);

		if (order !== Number.MAX_SAFE_INTEGER) {
			orders.push(order);
		}
	}

	return orders.length > 0 ? Math.min(...orders) : Number.MAX_SAFE_INTEGER;
}

function compareNodes(left: DocsTreeNode, right: DocsTreeNode, pages: Record<string, Doc>): number {
	const leftOrder = getNodeOrder(left, pages);
	const rightOrder = getNodeOrder(right, pages);

	if (leftOrder !== rightOrder) {
		return leftOrder - rightOrder;
	}

	return left.name.localeCompare(right.name);
}

export function normalizeDocOrder(value: unknown): number | undefined {
	return value == null || (typeof value === 'string' && value.trim() === '')
		? undefined
		: Number(value);
}

export function formatDocDirectoryTitle(name: string): string {
	return name
		.split('-')
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join(' ');
}

function getNodeTitle(node: DocsTreeNode, pages: Record<string, Doc>): string {
	if (node.title) {
		return node.title;
	}

	if (node.pageKey) {
		return pages[node.pageKey].title;
	}

	return formatDocDirectoryTitle(node.name);
}

async function readNavigationConfig(directory: string): Promise<DocsNavigationConfig> {
	try {
		const raw = await readFile(join(directory, 'navigation.yml'), 'utf-8');
		const value = load(raw);

		if (!value || typeof value !== 'object' || Array.isArray(value)) {
			throw new Error(`${join(directory, 'navigation.yml')} must contain an object`);
		}

		const config = value as Record<string, unknown>;

		const order = normalizeDocOrder(config.order);

		if (order !== undefined && !Number.isFinite(order)) {
			throw new Error(`${join(directory, 'navigation.yml')} has an invalid order`);
		}

		return { title: typeof config.title === 'string' ? config.title : undefined, order };
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
			return {};
		}

		throw error;
	}
}

export function insertDoc(root: DocsTreeNode, key: string): void {
	const segments = key.split('/').filter(Boolean);
	const isIndex = segments.at(-1) === 'index';
	const directorySegments = segments.slice(0, -1);

	let current = root;

	for (const segment of directorySegments) {
		let child = current.children.get(segment);

		if (!child) {
			child = { name: segment, children: new Map() };

			current.children.set(segment, child);
		}

		current = child;
	}

	if (isIndex) {
		current.pageKey = key;
		return;
	}

	const pageName = segments.at(-1);

	if (!pageName) {
		return;
	}

	let page = current.children.get(pageName);

	if (!page) {
		page = { name: pageName, children: new Map() };

		current.children.set(pageName, page);
	}

	page.pageKey = key;
}

export function toNavigation(
	node: DocsTreeNode,
	pages: Record<string, Doc>,
	includeSelf: boolean = false
): DocNavigationItem[] {
	const nodes: DocsTreeNode[] = [];

	if (includeSelf && node.pageKey) {
		nodes.push(node);
	}

	nodes.push(...node.children.values());

	nodes.sort((left, right) => compareNodes(left, right, pages));

	return nodes.map((child) => {
		const item: DocNavigationItem = { title: getNodeTitle(child, pages) };

		if (child.pageKey) {
			item.path = child.pageKey;
		}

		if (child.children.size > 0) {
			item.children = toNavigation(child, pages);
		}

		return item;
	});
}

export async function loadNodeConfigs(
	node: DocsTreeNode,
	docsRoot: string,
	directoryKey = ''
): Promise<void> {
	const directory = directoryKey ? join(docsRoot, directoryKey) : docsRoot;

	const config = await readNavigationConfig(directory);

	node.title = config.title;
	node.order = config.order;

	for (const child of node.children.values()) {
		const childDirectoryKey = directoryKey ? `${directoryKey}/${child.name}` : child.name;

		await loadNodeConfigs(child, docsRoot, childDirectoryKey);
	}
}
