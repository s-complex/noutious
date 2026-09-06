import type { Doc, DocNavigationItem } from '../types';

export interface DocsTreeNode {
    name: string;
    pageKey?: string;
    children: Map<string, DocsTreeNode>;
}

function getNodeOrder(
    node: DocsTreeNode,
    pages: Record<string, Doc>
): number {
    const orders: number[] = [];

    if (node.pageKey) {
        const order = pages[node.pageKey].order;

        if (order !== undefined) {
            orders.push(order);
        }
    }

    for (const child of node.children.values()) {
        const order = getNodeOrder(child, pages);

        if (order !== Number.MAX_SAFE_INTEGER) {
            orders.push(order);
        }
    }

    return orders.length > 0
        ? Math.min(...orders)
        : Number.MAX_SAFE_INTEGER;
}

function compareNodes(
    left: DocsTreeNode,
    right: DocsTreeNode,
    pages: Record<string, Doc>
): number {
    const leftOrder = getNodeOrder(left, pages);
    const rightOrder = getNodeOrder(right, pages);

    if (leftOrder !== rightOrder) {
        return leftOrder - rightOrder;
    }

    return left.name.localeCompare(right.name);
}

function getNodeTitle(
    node: DocsTreeNode,
    pages: Record<string, Doc>
): string {
    if (node.pageKey) {
        return pages[node.pageKey].title;
    }

    return node.name
        .split('-')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ');
}


export function insertDoc(
    root: DocsTreeNode,
    key: string
): void {
    const segments = key.split('/').filter(Boolean);
    let current = root;

    for (const segment of segments) {
        let child = current.children.get(segment);

        if (!child) {
            child = {
                name: segment,
                children: new Map(),
            };

            current.children.set(segment, child);
        }

        current = child;
    }

    current.pageKey = key;
}

export function toNavigation(
    node: DocsTreeNode,
    pages: Record<string, Doc>
): DocNavigationItem[] {
    const children = Array.from(node.children.values()).sort(
        (left, right) => compareNodes(left, right, pages)
    );

    return children.map((child) => {
        const navigationItem: DocNavigationItem = {
            title: getNodeTitle(child, pages),
        };

        if (child.pageKey) {
            navigationItem.path = child.pageKey;
        }

        if (child.children.size > 0) {
            navigationItem.children = toNavigation(child, pages);
        }

        return navigationItem;
    });
}


