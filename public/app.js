const appShell = document.querySelector(".app-shell");
const stage = document.querySelector("#stage");
const nodesLayer = document.querySelector("#nodes");
const linksLayer = document.querySelector("#links");
const promptForm = document.querySelector("#promptForm");
const seedInput = document.querySelector("#seedInput");
const historyButton = document.querySelector("#historyButton");
const historyPanel = document.querySelector("#historyPanel");
const historyList = document.querySelector("#historyList");
const closeHistory = document.querySelector("#closeHistory");
const selectionTray = document.querySelector("#selectionTray");
const selectedCount = document.querySelector("#selectedCount");
const selectedList = document.querySelector("#selectedList");
const clearSelected = document.querySelector("#clearSelected");
const ideaType = document.querySelector("#ideaType");
const ideaButton = document.querySelector("#ideaButton");
const ideaPanel = document.querySelector("#ideaPanel");
const ideaList = document.querySelector("#ideaList");
const closeIdeas = document.querySelector("#closeIdeas");
const toast = document.querySelector("#toast");

const STORAGE_KEY = "idea-web-state-v5";
const MIN_WORLD = {
  width: Math.max(window.innerWidth * 2.2, 1800),
  height: Math.max(window.innerHeight * 2.1, 1300)
};

const graph = {
  nodes: new Map(),
  edges: [],
  selected: new Set(),
  history: [],
  world: { ...MIN_WORLD },
  loadingAnchor: null,
  busy: false
};

const nodeElements = new Map();
let historyDirty = true;
let persistTimer = 0;

const request = {
  async post(path, body) {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload.error || "请求失败");
    }
    return payload;
  }
};

function uid(prefix = "node") {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function viewport() {
  return {
    width: appShell.clientWidth || window.innerWidth,
    height: appShell.clientHeight || window.innerHeight,
    left: appShell.scrollLeft,
    top: appShell.scrollTop
  };
}

function bottomInset() {
  return viewport().width < 720 ? 132 : 120;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function visibleCenter() {
  const view = viewport();
  return {
    x: view.left + view.width / 2,
    y: view.top + (view.height - bottomInset()) / 2
  };
}

function applyWorldSize() {
  graph.world.width = Math.max(graph.world.width, MIN_WORLD.width, viewport().width);
  graph.world.height = Math.max(graph.world.height, MIN_WORLD.height, viewport().height);
  stage.style.width = `${Math.round(graph.world.width)}px`;
  stage.style.height = `${Math.round(graph.world.height)}px`;
}

function nodeSize(node) {
  const zhWidth = String(node.zh || "").length * 15 + 42;
  const enWidth = String(node.en || "").length * 6 + 32;
  const wantedWidth = Math.max(zhWidth, enWidth);
  if (node.root || graph.selected.has(node.id)) {
    return { width: clamp(wantedWidth, 118, 178), height: 72 };
  }
  return { width: clamp(wantedWidth, 102, 158), height: 62 };
}

function growWorldToFit(x, y, node) {
  const size = nodeSize(node);
  const marginX = size.width / 2 + 180;
  const marginY = size.height / 2 + 170;
  let nextX = x;
  let nextY = y;

  if (nextX < marginX) {
    const shift = marginX - nextX + 360;
    for (const item of graph.nodes.values()) item.x += shift;
    nextX += shift;
    graph.world.width += shift;
    appShell.scrollLeft += shift;
  }

  if (nextY < marginY) {
    const shift = marginY - nextY + 320;
    for (const item of graph.nodes.values()) item.y += shift;
    nextY += shift;
    graph.world.height += shift;
    appShell.scrollTop += shift;
  }

  if (nextX > graph.world.width - marginX) {
    graph.world.width = nextX + marginX + 360;
  }

  if (nextY > graph.world.height - marginY) {
    graph.world.height = nextY + marginY + 320;
  }

  applyWorldSize();
  return { x: nextX, y: nextY };
}

function boundedPoint(x, y, node) {
  const fitted = growWorldToFit(x, y, node);
  const size = nodeSize(node);
  return {
    x: clamp(fitted.x, size.width / 2 + 22, graph.world.width - size.width / 2 - 22),
    y: clamp(fitted.y, size.height / 2 + 24, graph.world.height - size.height / 2 - 120)
  };
}

function movementWeight(node, focusIds) {
  if (focusIds.has(node.id)) return 0.28;
  if (node.root || graph.selected.has(node.id)) return 0.52;
  return 1;
}

function relaxGraph({ focusIds = [], iterations = 96 } = {}) {
  const nodes = [...graph.nodes.values()];
  if (!nodes.length) return;

  const focused = new Set(focusIds);
  const center = visibleCenter();

  for (let pass = 0; pass < iterations; pass += 1) {
    for (let index = 0; index < nodes.length; index += 1) {
      for (let next = index + 1; next < nodes.length; next += 1) {
        const a = nodes[index];
        const b = nodes[next];
        const aSize = nodeSize(a);
        const bSize = nodeSize(b);
        const gapX = (aSize.width + bSize.width) / 2 + 22;
        const gapY = (aSize.height + bSize.height) / 2 + 18;
        let dx = b.x - a.x;
        let dy = b.y - a.y;

        if (Math.abs(dx) < 0.1) dx = Math.random() - 0.5;
        if (Math.abs(dy) < 0.1) dy = Math.random() - 0.5;

        const overlapX = gapX - Math.abs(dx);
        const overlapY = gapY - Math.abs(dy);
        if (overlapX <= 0 || overlapY <= 0) continue;

        const pushOnX = overlapX < overlapY;
        const direction = pushOnX ? Math.sign(dx) : Math.sign(dy);
        const amount = (pushOnX ? overlapX : overlapY) + 1.5;
        const weightA = movementWeight(a, focused);
        const weightB = movementWeight(b, focused);
        const total = weightA + weightB || 1;
        const moveA = (amount * weightA) / total;
        const moveB = (amount * weightB) / total;

        if (pushOnX) {
          a.x -= direction * moveA;
          b.x += direction * moveB;
        } else {
          a.y -= direction * moveA;
          b.y += direction * moveB;
        }
      }
    }

    for (const node of nodes) {
      const weight = movementWeight(node, focused);
      if (weight > 0.5 && graph.nodes.size > 12) {
        node.x += (node.x - center.x) * 0.005;
        node.y += (node.y - center.y) * 0.005;
      }
      const safe = boundedPoint(node.x, node.y, node);
      node.x = safe.x;
      node.y = safe.y;
    }
  }
}

function existingWords() {
  return [...graph.nodes.values()].map((node) => node.zh);
}

function selectedWords() {
  return [...graph.selected]
    .map((id) => graph.nodes.get(id)?.zh)
    .filter(Boolean);
}

function serializeState() {
  return {
    version: 5,
    world: graph.world,
    scroll: {
      left: appShell.scrollLeft,
      top: appShell.scrollTop
    },
    nodes: [...graph.nodes.values()],
    edges: graph.edges
      .filter((edge) => !edge.loading)
      .map(({ from, to }) => ({ from, to })),
    selected: [...graph.selected].filter((id) => graph.nodes.has(id)),
    history: graph.history
  };
}

function persistState() {
  window.clearTimeout(persistTimer);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serializeState()));
  } catch {
    // Ignore storage quota/private mode failures.
  }
}

function schedulePersist(delay = 420) {
  if (graph.busy) return;
  window.clearTimeout(persistTimer);
  persistTimer = window.setTimeout(persistState, delay);
}

function restoreState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const saved = JSON.parse(raw);
    if (!saved || saved.version !== 5) return false;

    graph.world = {
      width: Math.max(Number(saved.world?.width) || 0, MIN_WORLD.width),
      height: Math.max(Number(saved.world?.height) || 0, MIN_WORLD.height)
    };
    graph.nodes = new Map(
      Array.isArray(saved.nodes)
        ? saved.nodes
            .filter((node) => node?.id && node?.zh)
            .map((node) => [node.id, node])
        : []
    );
    graph.edges = Array.isArray(saved.edges)
      ? saved.edges.filter((edge) => graph.nodes.has(edge.from) && graph.nodes.has(edge.to))
      : [];
    graph.selected = new Set(
      Array.isArray(saved.selected) ? saved.selected.filter((id) => graph.nodes.has(id)) : []
    );
    graph.history = Array.isArray(saved.history) ? saved.history.slice(0, 30) : [];
    historyDirty = true;
    applyWorldSize();
    requestAnimationFrame(() => {
      appShell.scrollLeft = Number(saved.scroll?.left) || 0;
      appShell.scrollTop = Number(saved.scroll?.top) || 0;
    });
    return true;
  } catch {
    return false;
  }
}

function createNode({
  zh,
  en = "",
  note = "",
  x,
  y,
  root = false,
  renderNow = true,
  fitWorld = true
}) {
  const id = uid();
  const node = { id, zh, en, note, x, y, root };
  const safe = fitWorld
    ? boundedPoint(x, y, node)
    : {
        x: clamp(x, 24, graph.world.width - 24),
        y: clamp(y, 24, graph.world.height - 120)
      };
  node.x = safe.x;
  node.y = safe.y;
  graph.nodes.set(id, node);
  if (renderNow) render();
  return node;
}

function addEdge(from, to, loading = false) {
  if (!from || !to || from === to) return;
  const key = `${from}->${to}`;
  if (graph.edges.some((edge) => `${edge.from}->${edge.to}` === key)) return;
  graph.edges.push({ from, to, loading });
}

function flowerRadius(count = 8) {
  const narrow = viewport().width < 720;
  if (count <= 6) return narrow ? 96 : 118;
  return narrow ? 108 : 138;
}

function flowerOuterRadius(count = 8) {
  return flowerRadius(count) + 92;
}

function fitFlowerCenter(center, count = 8) {
  const outer = flowerOuterRadius(count);
  let next = { ...center };
  const minX = outer + 42;
  const minY = outer + 42;

  if (next.x < minX) {
    const shift = minX - next.x + 260;
    for (const node of graph.nodes.values()) node.x += shift;
    next.x += shift;
    graph.world.width += shift;
    appShell.scrollLeft += shift;
  }

  if (next.y < minY) {
    const shift = minY - next.y + 240;
    for (const node of graph.nodes.values()) node.y += shift;
    next.y += shift;
    graph.world.height += shift;
    appShell.scrollTop += shift;
  }

  if (next.x + outer + 42 > graph.world.width) {
    graph.world.width = next.x + outer + 320;
  }

  if (next.y + outer + bottomInset() > graph.world.height) {
    graph.world.height = next.y + outer + bottomInset() + 260;
  }

  applyWorldSize();
  return next;
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clusterCollisionScore(center, count = 8) {
  const outer = flowerOuterRadius(count);
  let score = 0;
  for (const node of graph.nodes.values()) {
    const size = nodeSize(node);
    const buffer = outer + Math.max(size.width, size.height) / 2 + 70;
    const gap = distance(center, node);
    if (gap < buffer) {
      score += (buffer - gap) ** 2;
    }
  }
  const viewCenter = visibleCenter();
  score += distance(center, viewCenter) * 0.12;
  return score;
}

function findFlowerCenter(originNode = null, count = 8) {
  const viewCenter = visibleCenter();
  if (!graph.nodes.size) return fitFlowerCenter(viewCenter, count);

  const origin = originNode || viewCenter;
  const spacing = viewport().width < 720 ? 360 : 470;
  const angleOffsets = [0, Math.PI, Math.PI / 2, -Math.PI / 2, 0.78, -0.78, 2.36, -2.36];
  const distanceSteps = [spacing, spacing * 1.22, spacing * 1.52, spacing * 1.9];
  const candidates = [];

  for (const step of distanceSteps) {
    for (const offset of angleOffsets) {
      const angle = offset;
      candidates.push({
        x: origin.x + Math.cos(angle) * step,
        y: origin.y + Math.sin(angle) * step
      });
    }
  }

  const best = candidates.reduce(
    (winner, point) => {
      const score = clusterCollisionScore(point, count);
      return score < winner.score ? { point, score } : winner;
    },
    { point: candidates[0], score: Infinity }
  ).point;

  return fitFlowerCenter(best, count);
}

function parentNode(anchor) {
  const incoming = graph.edges.find((edge) => edge.to === anchor.id && !edge.loading);
  return incoming ? graph.nodes.get(incoming.from) : null;
}

function contextCenter(ids) {
  const nodes = ids.map((id) => graph.nodes.get(id)).filter(Boolean);
  if (!nodes.length) return null;
  return {
    x: nodes.reduce((sum, node) => sum + node.x, 0) / nodes.length,
    y: nodes.reduce((sum, node) => sum + node.y, 0) / nodes.length
  };
}

function branchAngle(anchor, selectedContext = []) {
  const parent = parentNode(anchor);
  if (parent) {
    return Math.atan2(anchor.y - parent.y, anchor.x - parent.x);
  }

  const center = contextCenter(selectedContext);
  if (center) {
    return Math.atan2(anchor.y - center.y, anchor.x - center.x);
  }

  return null;
}

function layoutChildren(anchor, count) {
  const radius = flowerRadius(count);
  const start = -Math.PI / 2;

  return Array.from({ length: count }, (_, index) => {
    const angle = start + (index / Math.max(1, count)) * Math.PI * 2;
    return {
      x: anchor.x + Math.cos(angle) * radius,
      y: anchor.y + Math.sin(angle) * radius
    };
  });
}

function updatePromptDocked() {
  promptForm.classList.toggle("is-center", graph.nodes.size === 0);
  promptForm.classList.toggle("is-docked", graph.nodes.size > 0);
}

function renderLinks() {
  linksLayer.setAttribute("viewBox", `0 0 ${graph.world.width} ${graph.world.height}`);
  const fragment = document.createDocumentFragment();

  for (const edge of graph.edges) {
    const from = graph.nodes.get(edge.from);
    const to = graph.nodes.get(edge.to);
    if (!from || !to) continue;
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", from.x);
    line.setAttribute("y1", from.y);
    line.setAttribute("x2", to.x);
    line.setAttribute("y2", to.y);
    if (graph.selected.has(from.id) || graph.selected.has(to.id)) {
      line.classList.add("is-selected");
    }
    if (edge.loading) {
      line.classList.add("is-loading");
    }
    fragment.append(line);
  }
  linksLayer.replaceChildren(fragment);
}

function renderNodes() {
  const liveIds = new Set();
  for (const node of graph.nodes.values()) {
    liveIds.add(node.id);
    let element = nodeElements.get(node.id);
    if (!element) {
      element = document.createElement("button");
      element.type = "button";
      element.className = "word-node";
      element.dataset.id = node.id;
      element.addEventListener("click", () => expandFromNode(node.id));
      element.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        toggleSelected(node.id);
      });
      nodesLayer.append(element);
      nodeElements.set(node.id, element);
    }

    element.style.setProperty("--node-x", `${node.x}px`);
    element.style.setProperty("--node-y", `${node.y}px`);
    element.style.zIndex = graph.loadingAnchor === node.id
      ? 9
      : graph.selected.has(node.id)
        ? 8
        : node.root
          ? 7
          : 2;
    element.classList.toggle("is-root", node.root);
    element.classList.toggle("is-selected", graph.selected.has(node.id));
    element.classList.toggle("is-loading", graph.loadingAnchor === node.id);
    element.title = node.note || node.zh;
    const contentKey = `${node.zh}|${node.en || ""}`;
    if (element.dataset.contentKey !== contentKey) {
      element.dataset.contentKey = contentKey;
      element.innerHTML = `
        <span class="word-text">${escapeHtml(node.zh)}</span>
        <span class="word-en">${escapeHtml(node.en || " ")}</span>
      `;
    }
  }

  for (const [id, element] of nodeElements) {
    if (!liveIds.has(id)) {
      element.remove();
      nodeElements.delete(id);
    }
  }
}

function renderSelection() {
  const words = selectedWords();
  selectedCount.textContent = `已选 ${words.length}`;
  selectedList.innerHTML = words.map((word) => `<span class="selected-chip">${escapeHtml(word)}</span>`).join("");
  selectionTray.classList.toggle("is-open", words.length > 0);
  ideaButton.disabled = words.length < 2 || graph.busy;
}

function renderHistory() {
  if (!historyDirty) return;
  if (!graph.history.length) {
    historyList.innerHTML = `<div class="history-item"><strong>暂无记录</strong><span>输入后会自动保存</span></div>`;
    historyDirty = false;
    return;
  }
  historyList.innerHTML = graph.history
    .map(
      (item) => `
        <button class="history-item" type="button" data-id="${item.id}">
          <strong>${escapeHtml(item.seed)}</strong>
          <span>${escapeHtml(item.time)} · ${item.selectedCount ? `连接 ${item.selectedCount} 个已选词` : "新发散"}</span>
        </button>
      `
    )
    .join("");
  historyDirty = false;
}

function render() {
  applyWorldSize();
  updatePromptDocked();
  renderLinks();
  renderNodes();
  renderSelection();
  renderHistory();
  schedulePersist();
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function focusNode(node) {
  scrollToFlower(node);
}

function scrollToFlower(centerNode, behavior = "smooth") {
  const view = viewport();
  appShell.scrollTo({
    left: clamp(centerNode.x - view.width / 2, 0, Math.max(0, graph.world.width - view.width)),
    top: clamp(
      centerNode.y - (view.height - bottomInset()) / 2,
      0,
      Math.max(0, graph.world.height - view.height)
    ),
    behavior
  });
}

function scrollToNodes(ids, behavior = "smooth") {
  const nodes = ids.map((id) => graph.nodes.get(id)).filter(Boolean);
  if (!nodes.length) return;

  const bounds = nodes.reduce(
    (box, node) => {
      const size = nodeSize(node);
      return {
        left: Math.min(box.left, node.x - size.width / 2),
        top: Math.min(box.top, node.y - size.height / 2),
        right: Math.max(box.right, node.x + size.width / 2),
        bottom: Math.max(box.bottom, node.y + size.height / 2)
      };
    },
    { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  );
  const view = viewport();
  const padding = 90;
  const fullyVisible =
    bounds.left >= view.left + padding &&
    bounds.right <= view.left + view.width - padding &&
    bounds.top >= view.top + padding &&
    bounds.bottom <= view.top + view.height - padding;

  if (fullyVisible) return;

  appShell.scrollTo({
    left: clamp(
      (bounds.left + bounds.right - view.width) / 2,
      0,
      Math.max(0, graph.world.width - view.width)
    ),
    top: clamp(
      (bounds.top + bounds.bottom - view.height) / 2,
      0,
      Math.max(0, graph.world.height - view.height)
    ),
    behavior
  });
}

function toastMessage(message) {
  toast.textContent = message;
  toast.classList.add("is-open");
  window.clearTimeout(toastMessage.timer);
  toastMessage.timer = window.setTimeout(() => {
    toast.classList.remove("is-open");
  }, 2600);
}

function setBusy(value, anchorId = null) {
  graph.busy = value;
  graph.loadingAnchor = value ? anchorId : null;
  promptForm.querySelector("button").disabled = value;
  ideaButton.disabled = value || selectedWords().length < 2;
  render();
}

function addHistory(seed, node, selectedCount) {
  graph.history.unshift({
    id: node.id,
    seed,
    selectedCount,
    time: new Intl.DateTimeFormat("zh-CN", {
      hour: "2-digit",
      minute: "2-digit"
    }).format(new Date())
  });
  graph.history = graph.history.slice(0, 14);
  historyDirty = true;
}

async function expand(seed, anchorNode, newRoot = null) {
  const selectedIds = [...graph.selected];
  setBusy(true, anchorNode?.id || newRoot?.id || null);
  const loadingEdges = [];

  try {
    const payload = await request.post("/api/expand", {
      seed,
      anchor: anchorNode?.zh || newRoot?.zh || "",
      selected: selectedWords(),
      existing: existingWords()
    });

    const terms = payload.terms || [];
    if (!terms.length) {
      toastMessage("没有拿到可用词语，再试一个方向。");
      return;
    }

    const anchor = anchorNode || newRoot;
    if (anchor && !anchor.en && payload.seedEn) {
      anchor.en = payload.seedEn;
    }
    const fittedAnchor = fitFlowerCenter({ x: anchor.x, y: anchor.y }, terms.length);
    anchor.x = fittedAnchor.x;
    anchor.y = fittedAnchor.y;
    const positions = layoutChildren(anchor, terms.length);
    const createdIds = [];
    terms.forEach((term, index) => {
      const child = createNode({
        zh: term.zh,
        en: term.en,
        note: term.note,
        x: positions[index].x,
        y: positions[index].y,
        renderNow: false,
        fitWorld: false
      });
      createdIds.push(child.id);
      addEdge(anchor.id, child.id);
    });
    render();
    scrollToFlower(anchor);
  } catch (error) {
    toastMessage(error.message);
  } finally {
    graph.edges = graph.edges.filter((edge) => !loadingEdges.includes(edge.tempId));
    setBusy(false);
  }
}

async function expandFromNode(id) {
  if (graph.busy) return;
  const node = graph.nodes.get(id);
  if (!node) return;
  const center = findFlowerCenter(node, 8);
  const hub = createNode({
    zh: node.zh,
    en: node.en,
    note: node.note,
    x: center.x,
    y: center.y,
    root: true,
    renderNow: false,
    fitWorld: false
  });
  addEdge(node.id, hub.id);
  addHistory(node.zh, hub, 0);
  render();
  scrollToFlower(hub, "smooth");
  await expand(node.zh, hub, hub);
}

function toggleSelected(id) {
  if (!graph.nodes.has(id)) return;
  if (graph.selected.has(id)) {
    graph.selected.delete(id);
  } else {
    graph.selected.add(id);
  }
  render();
}

function resetIfNewStart() {
  graph.selected.clear();
}

async function submitSeed(event) {
  event.preventDefault();
  if (graph.busy) return;

  const seed = seedInput.value.trim();
  if (!seed) return;
  seedInput.value = "";

  const selectedIds = [...graph.selected];
  const hasConnection = selectedIds.length > 0 && graph.nodes.size > 0;

  if (!hasConnection) resetIfNewStart();

  const viewCenter = visibleCenter();
  const selectedCenter = contextCenter(selectedIds);
  const flowerCenter = hasConnection
    ? findFlowerCenter(selectedCenter, 8)
    : graph.nodes.size
      ? findFlowerCenter(null, 8)
      : viewCenter;
  const rootX = flowerCenter.x;
  const rootY = flowerCenter.y;

  const root = createNode({
    zh: seed,
    en: "",
    x: rootX,
    y: rootY,
    root: true,
    renderNow: false,
    fitWorld: false
  });

  if (hasConnection) {
    for (const selectedId of selectedIds) addEdge(selectedId, root.id);
  }

  addHistory(seed, root, selectedIds.length);
  render();
  await expand(seed, root, root);
}

async function generateIdeas() {
  if (graph.busy) return;
  const words = selectedWords();
  if (words.length < 2) {
    toastMessage("至少选择 2 个词。");
    return;
  }

  ideaPanel.classList.add("is-open");
  ideaList.innerHTML = `<div class="idea-card"><strong>生成中</strong><p>正在组合已选词。</p></div>`;
  setBusy(true);

  try {
    const payload = await request.post("/api/ideas", {
      selected: words,
      ideaType: ideaType.value.trim()
    });
    const ideas = payload.ideas || [];
    if (!ideas.length) {
      ideaList.innerHTML = `<div class="idea-card"><strong>未生成方案</strong><p>可以换一组词再试。</p></div>`;
      return;
    }
    ideaList.innerHTML = ideas
      .map(
        (idea) => `
          <article class="idea-card">
            <strong>${escapeHtml(idea.title)}</strong>
            <p>${escapeHtml(idea.summary)}</p>
            <div class="idea-tags">
              ${(idea.tags || []).map((tag) => `<span>${escapeHtml(tag)}</span>`).join("")}
            </div>
          </article>
        `
      )
      .join("");
  } catch (error) {
    ideaList.innerHTML = `<div class="idea-card"><strong>生成失败</strong><p>${escapeHtml(error.message)}</p></div>`;
  } finally {
    setBusy(false);
  }
}

function resizeGraph() {
  applyWorldSize();
  for (const node of graph.nodes.values()) {
    const safe = boundedPoint(node.x, node.y, node);
    node.x = safe.x;
    node.y = safe.y;
  }
  render();
}

function centerInitialView() {
  applyWorldSize();
  requestAnimationFrame(() => {
    appShell.scrollLeft = Math.max(0, (graph.world.width - viewport().width) / 2);
    appShell.scrollTop = Math.max(0, (graph.world.height - viewport().height) / 2);
    persistState();
  });
}

promptForm.addEventListener("submit", submitSeed);
historyButton.addEventListener("click", () => historyPanel.classList.toggle("is-open"));
closeHistory.addEventListener("click", () => historyPanel.classList.remove("is-open"));
historyList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-id]");
  if (!button) return;
  const node = graph.nodes.get(button.dataset.id);
  if (node) {
    focusNode(node);
    historyPanel.classList.remove("is-open");
  }
});
clearSelected.addEventListener("click", () => {
  graph.selected.clear();
  render();
});
ideaButton.addEventListener("click", generateIdeas);
closeIdeas.addEventListener("click", () => ideaPanel.classList.remove("is-open"));
window.addEventListener("resize", resizeGraph);

let scrollSaveTimer = 0;
appShell.addEventListener(
  "scroll",
  () => {
    window.clearTimeout(scrollSaveTimer);
    scrollSaveTimer = window.setTimeout(() => schedulePersist(40), 180);
  },
  { passive: true }
);

let panState = null;
stage.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || event.target.closest(".word-node")) return;
  panState = {
    x: event.clientX,
    y: event.clientY,
    left: appShell.scrollLeft,
    top: appShell.scrollTop
  };
  stage.classList.add("is-panning");
  stage.setPointerCapture(event.pointerId);
});

stage.addEventListener("pointermove", (event) => {
  if (!panState) return;
  appShell.scrollLeft = panState.left - (event.clientX - panState.x);
  appShell.scrollTop = panState.top - (event.clientY - panState.y);
});

function stopPanning(event) {
  if (!panState) return;
  panState = null;
  stage.classList.remove("is-panning");
  if (event?.pointerId && stage.hasPointerCapture(event.pointerId)) {
    stage.releasePointerCapture(event.pointerId);
  }
  schedulePersist(40);
}

stage.addEventListener("pointerup", stopPanning);
stage.addEventListener("pointercancel", stopPanning);

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    historyPanel.classList.remove("is-open");
    ideaPanel.classList.remove("is-open");
  }
});

const restored = restoreState();
if (!restored) centerInitialView();
render();
