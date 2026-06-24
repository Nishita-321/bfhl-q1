// Core logic for POST /bfhl — parse node-edge strings into hierarchy trees.

const VALID = /^[A-Z]->[A-Z]$/;

// Validate one raw entry. Returns normalized "X->Y" if valid, else null.
function normalizeEdge(raw) {
    const s = typeof raw === "string" ? raw.trim() : "";
    if (!VALID.test(s)) return null;
    if (s[0] === s[3]) return null; // self-loop A->A is invalid
    return s;
}

// Longest root-to-leaf path measured in node count.
function computeDepth(node, childrenOf) {
    const kids = childrenOf.get(node) || [];
    if (kids.length === 0) return 1;
    let max = 0;
    for (const c of kids) {
        const d = computeDepth(c, childrenOf);
        if (d > max) max = d;
    }
    return 1 + max;
}

// Build nested tree object rooted at `node`.
function buildTree(node, childrenOf) {
    const obj = {};
    for (const c of childrenOf.get(node) || []) {
        obj[c] = buildTree(c, childrenOf);
    }
    return obj;
}

export function processData(data) {
    const invalid_entries = [];
    const duplicate_edges = [];
    const seen = new Set();      // first occurrence of an edge
    const dupSeen = new Set();   // already pushed to duplicate_edges
    const edges = [];            // first-occurrence valid edges, in order

    const list = Array.isArray(data) ? data : [];

    for (const raw of list) {
        const norm = normalizeEdge(raw);
        if (norm === null) {
            invalid_entries.push(typeof raw === "string" ? raw : String(raw));
            continue;
        }
        if (seen.has(norm)) {
            if (!dupSeen.has(norm)) {
                duplicate_edges.push(norm);
                dupSeen.add(norm);
            }
            continue;
        }
        seen.add(norm);
        edges.push({ parent: norm[0], child: norm[3] });
    }

    // First-encountered parent wins; later parents for a taken child are discarded.
    const parentOf = new Map();    // child -> parent
    const childrenOf = new Map();  // parent -> [children]
    const nodes = new Set();
    const winning = [];

    for (const e of edges) {
        if (parentOf.has(e.child)) continue; // child already has a parent
        parentOf.set(e.child, e.parent);
        if (!childrenOf.has(e.parent)) childrenOf.set(e.parent, []);
        childrenOf.get(e.parent).push(e.child);
        nodes.add(e.parent);
        nodes.add(e.child);
        winning.push(e);
    }

    // Undirected adjacency over winning edges for component detection.
    const adj = new Map();
    const link = (a, b) => {
        if (!adj.has(a)) adj.set(a, []);
        adj.get(a).push(b);
    };
    for (const e of winning) {
        link(e.parent, e.child);
        link(e.child, e.parent);
    }
    for (const n of nodes) if (!adj.has(n)) adj.set(n, []);

    // Group into connected components, ordered by first edge appearance.
    const visited = new Set();
    const groups = [];
    for (const e of winning) {
        for (const start of [e.parent, e.child]) {
            if (visited.has(start)) continue;
            const comp = [];
            const queue = [start];
            visited.add(start);
            while (queue.length) {
                const cur = queue.shift();
                comp.push(cur);
                for (const nb of adj.get(cur)) {
                    if (!visited.has(nb)) {
                        visited.add(nb);
                        queue.push(nb);
                    }
                }
            }
            groups.push(comp);
        }
    }

    const hierarchies = [];
    for (const comp of groups) {
        const roots = comp.filter(n => !parentOf.has(n));
        if (roots.length === 0) {
            // Pure cycle — no node without a parent.
            const root = [...comp].sort()[0];
            hierarchies.push({ root, tree: {}, has_cycle: true });
        } else {
            const root = roots.sort()[0];
            hierarchies.push({
                root,
                tree: { [root]: buildTree(root, childrenOf) },
                depth: computeDepth(root, childrenOf)
            });
        }
    }

    // Summary.
    const trees = hierarchies.filter(h => !h.has_cycle);
    const cycles = hierarchies.filter(h => h.has_cycle);
    let largest = null;
    for (const t of trees) {
        if (!largest ||
            t.depth > largest.depth ||
            (t.depth === largest.depth && t.root < largest.root)) {
            largest = t;
        }
    }

    return {
        hierarchies,
        invalid_entries,
        duplicate_edges,
        summary: {
            total_trees: trees.length,
            total_cycles: cycles.length,
            largest_tree_root: largest ? largest.root : ""
        }
    };
}
