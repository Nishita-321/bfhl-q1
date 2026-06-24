const el = (id) => document.getElementById(id);

const SAMPLE = [
    "A->B", "A->C", "B->D", "C->E", "E->F",
    "X->Y", "Y->Z", "Z->X",
    "P->Q", "Q->R",
    "G->H", "G->H", "G->I",
    "hello", "1->2", "A->"
].join("\n");

let lastResponse = null;
let currentView = "graph"; // "graph" | "text"

// Split textarea on newlines, commas, or whitespace runs into entries.
function parseInput(text) {
    return text
        .split(/[\n,]+/)
        .flatMap(s => s.trim().split(/\s+(?=[A-Za-z0-9]+->)/)) // allow "A->B  C->D" on one line
        .map(s => s.trim())
        .filter(Boolean);
}

// ---- SVG tree rendering -----------------------------------------------------

const NODE_R = 17;
const H_GAP = 54;   // horizontal spacing between leaves
const V_GAP = 74;   // vertical spacing between levels
const PAD = 26;

// Lay out a nested tree {root:{child:{...}}} into positioned nodes + edges.
function layoutTree(treeObj) {
    const keys = Object.keys(treeObj);
    if (keys.length === 0) return null;
    const rootLabel = keys[0];

    const nodes = [];
    const edges = [];
    let leafX = 0;

    function walk(label, childrenObj, depth) {
        const childKeys = Object.keys(childrenObj);
        const id = nodes.length;
        const node = { id, label, depth, x: 0, y: PAD + depth * V_GAP, isRoot: depth === 0 };
        nodes.push(node);

        if (childKeys.length === 0) {
            node.x = PAD + NODE_R + leafX * H_GAP;
            leafX++;
        } else {
            const childIds = [];
            for (const ck of childKeys) {
                const cid = walk(ck, childrenObj[ck], depth + 1);
                childIds.push(cid);
                edges.push([id, cid]);
            }
            // Parent centered over its children.
            const first = nodes[childIds[0]].x;
            const last = nodes[childIds[childIds.length - 1]].x;
            node.x = (first + last) / 2;
        }
        return id;
    }

    walk(rootLabel, treeObj[rootLabel], 0);

    const maxX = Math.max(...nodes.map(n => n.x));
    const maxY = Math.max(...nodes.map(n => n.y));
    return { nodes, edges, width: maxX + NODE_R + PAD, height: maxY + NODE_R + PAD };
}

function renderGraph(treeObj) {
    const layout = layoutTree(treeObj);
    if (!layout) return "";
    const { nodes, edges, width, height } = layout;

    let svg = `<div class="graph-wrap"><svg class="tree-svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`;

    // Edges as smooth curves.
    for (const [a, b] of edges) {
        const p = nodes[a], c = nodes[b];
        const midY = (p.y + c.y) / 2;
        svg += `<path class="edge" d="M ${p.x} ${p.y + NODE_R} C ${p.x} ${midY}, ${c.x} ${midY}, ${c.x} ${c.y - NODE_R}" />`;
    }

    // Nodes.
    nodes.forEach((n, i) => {
        svg += `<g class="node ${n.isRoot ? "node-root" : ""}" style="animation-delay:${i * 35}ms">
            <circle class="node-circle" cx="${n.x}" cy="${n.y}" r="${NODE_R}" />
            <text class="node-label" x="${n.x}" y="${n.y}">${escapeHtml(n.label)}</text>
        </g>`;
    });

    svg += `</svg></div>`;
    return svg;
}

// ---- Text (nested list) rendering ------------------------------------------

function renderTree(obj) {
    const keys = Object.keys(obj);
    if (keys.length === 0) return "";
    let html = "<ul>";
    for (const k of keys) {
        html += `<li><span class="node-label">${escapeHtml(k)}</span>${renderTree(obj[k])}</li>`;
    }
    return html + "</ul>";
}

// ---- Results ----------------------------------------------------------------

function renderResults(res) {
    lastResponse = res;
    el("results").classList.remove("hidden");

    const s = res.summary || {};
    el("summary").innerHTML = `
        <div class="card"><div class="num">${s.total_trees ?? 0}</div><div class="label">Trees</div></div>
        <div class="card"><div class="num">${s.total_cycles ?? 0}</div><div class="label">Cycles</div></div>
        <div class="card"><div class="num">${s.largest_tree_root || "—"}</div><div class="label">Largest tree root</div></div>`;

    renderHierarchies(res.hierarchies || []);

    const inv = res.invalid_entries || [];
    const dup = res.duplicate_edges || [];
    el("invalid").innerHTML = chips(inv, "bad");
    el("duplicates").innerHTML = chips(dup, "dup");
    el("invalid-count").textContent = inv.length;
    el("dup-count").textContent = dup.length;

    el("raw").textContent = JSON.stringify(res, null, 2);
}

function renderHierarchies(list) {
    const cont = el("hierarchies");
    cont.innerHTML = "";
    if (list.length === 0) {
        cont.innerHTML = `<p class="empty">No hierarchies produced.</p>`;
        return;
    }
    for (const h of list) {
        const card = document.createElement("div");
        card.className = "hier";
        const cyclic = h.has_cycle === true;
        const badge = cyclic
            ? `<span class="badge cycle">cycle</span>`
            : `<span class="badge tree">depth ${h.depth}</span>`;
        let body;
        if (cyclic) {
            body = `<div class="cycle-note"><span class="ring">↺</span>Cycle detected — no spanning tree.</div>`;
        } else {
            body = currentView === "graph" ? renderGraph(h.tree) : `<div class="tree-view">${renderTree(h.tree)}</div>`;
        }
        card.innerHTML = `
            <div class="hier-head">
                <span class="root">root: ${escapeHtml(h.root)} <small>${cyclic ? "" : nodeCount(h.tree) + " nodes"}</small></span>
                ${badge}
            </div>
            ${body}`;
        cont.appendChild(card);
    }
}

function nodeCount(obj) {
    let n = 0;
    for (const k of Object.keys(obj)) n += 1 + nodeCount(obj[k]);
    return n;
}

function chips(arr, cls) {
    if (!arr || arr.length === 0) return `<span class="empty">none</span>`;
    return arr.map(x => `<span class="chip ${cls}">${escapeHtml(String(x)) || "·empty·"}</span>`).join("");
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

// ---- Networking -------------------------------------------------------------

async function submit() {
    const data = parseInput(el("input").value);
    el("error").classList.add("hidden");
    const status = el("status");
    status.textContent = "Processing…";
    status.classList.remove("ok");
    el("submit").disabled = true;

    try {
        const r = await fetch("/bfhl", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ data })
        });
        if (!r.ok) throw new Error(`Server returned ${r.status} ${r.statusText}`);
        const json = await r.json();
        renderResults(json);
        status.textContent = `Done · ${data.length} entries processed`;
        status.classList.add("ok");
    } catch (err) {
        el("results").classList.add("hidden");
        const e = el("error");
        e.classList.remove("hidden");
        e.textContent = `API call failed: ${err.message}`;
        status.textContent = "";
    } finally {
        el("submit").disabled = false;
    }
}

// ---- Wiring -----------------------------------------------------------------

el("submit").addEventListener("click", submit);
el("sample").addEventListener("click", () => { el("input").value = SAMPLE; });
el("clear").addEventListener("click", () => {
    el("input").value = "";
    el("results").classList.add("hidden");
    el("error").classList.add("hidden");
    el("status").textContent = "";
});

el("input").addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); submit(); }
});

document.querySelectorAll(".view-toggle button").forEach(btn => {
    btn.addEventListener("click", () => {
        document.querySelectorAll(".view-toggle button").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        currentView = btn.dataset.view;
        if (lastResponse) renderHierarchies(lastResponse.hierarchies || []);
    });
});

el("copy").addEventListener("click", async (e) => {
    e.preventDefault();
    if (!lastResponse) return;
    try {
        await navigator.clipboard.writeText(JSON.stringify(lastResponse, null, 2));
        e.target.textContent = "Copied!";
        setTimeout(() => { e.target.textContent = "Copy"; }, 1400);
    } catch { e.target.textContent = "Failed"; }
});
