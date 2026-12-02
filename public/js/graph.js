const COLORS = { fragment: '#68a9d3', catalyst: '#e9b473', joined: '#8ea8b1' };
export const GRAPH_REACTION_LIMIT = 120;
const hash = text => { let h = 2166136261; for (const char of text) h = Math.imul(h ^ char.charCodeAt(0), 16777619); return h >>> 0; };

/** A dependency-free canvas view. Layout state never feeds back into the chemical model. */
export class NetworkGraph {
  constructor(canvas, { onSelect, onLayout } = {}) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.onSelect = onSelect; this.onLayout = onLayout;
    this.nodes = []; this.edges = []; this.zoom = 1; this.offset = { x: 0, y: 0 };
    this.paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.ticks = 0; this.frame = null; this.selected = null;
    this.observer = new ResizeObserver(() => this.resize()); this.observer.observe(canvas);
    canvas.addEventListener('pointerdown', event => this.pointerDown(event));
    canvas.addEventListener('pointermove', event => this.pointerMove(event));
    canvas.addEventListener('pointerup', event => this.pointerUp(event));
    canvas.addEventListener('pointercancel', () => { this.drag = null; });
    canvas.addEventListener('keydown', event => {
      const shifts = { ArrowLeft: [30, 0], ArrowRight: [-30, 0], ArrowUp: [0, 30], ArrowDown: [0, -30] };
      if (shifts[event.key]) { event.preventDefault(); this.offset.x += shifts[event.key][0]; this.offset.y += shifts[event.key][1]; this.draw(); }
      if (event.key === '+' || event.key === '=') { event.preventDefault(); this.zoomBy(1.2); }
      if (event.key === '-') { event.preventDefault(); this.zoomBy(1 / 1.2); }
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.stop(); else this.start(); });
    this.resize();
  }
  resize() {
    const bounds = this.canvas.getBoundingClientRect(); this.width = bounds.width; this.height = bounds.height;
    this.ratio = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.ratio); this.canvas.height = Math.round(this.height * this.ratio);
    if (this.nodes.length) this.fit(); else this.draw();
  }
  setNetwork(model) {
    const old = new Map(this.nodes.map(n => [n.id, n]));
    const values = new Map(model.ChemicalHistory.map(chem => [chem.StringValue, { food: chem.IsInInitialFoodSet, present: true }]));
    const reactions = model.Reactions.slice(0, GRAPH_REACTION_LIMIT);
    for (const reaction of reactions) for (const value of [...reaction.Cleavages, ...reaction.Catalysts, ...reaction.Condensates])
      if (!values.has(value)) values.set(value, { food: false, present: false });
    this.nodes = []; this.edges = [];
    const add = (id, label, attributes) => {
      const previous = old.get(id); const seed = hash(id); const angle = seed / 4294967296 * Math.PI * 2;
      const radius = 70 + Math.sqrt((seed % 991) / 991) * 210;
      const node = { id, label, ...attributes, x: previous?.x ?? Math.cos(angle) * radius,
        y: previous?.y ?? Math.sin(angle) * radius, vx: 0, vy: 0 };
      node.width = node.reaction ? 9 : Math.max(node.food ? 29 : 34, label.length * 8 + 18);
      this.nodes.push(node); return node;
    };
    const chemicals = new Map([...values].map(([value, attributes]) => [value, add(`c:${value}`, value, attributes)]));
    reactions.forEach((reaction, index) => {
      const node = add(`r:${index}`, '', { reaction: true });
      for (const value of reaction.Cleavages) this.edges.push({ a: chemicals.get(value), b: node, role: 'fragment' });
      for (const value of reaction.Catalysts) this.edges.push({ a: chemicals.get(value), b: node, role: 'catalyst' });
      for (const value of reaction.Condensates) this.edges.push({ a: node, b: chemicals.get(value), role: 'joined' });
    });
    this.ticks = 0; this.fit(); this.draw(); this.start(); this.notify();
    return { shown: reactions.length, total: model.Reactions.length };
  }
  notify() { this.onLayout?.({ paused: this.paused, settled: this.ticks >= 320 }); }
  stop() { if (this.frame !== null) cancelAnimationFrame(this.frame); this.frame = null; }
  start() {
    if (this.frame !== null || this.paused || document.hidden || this.ticks >= 320) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      this.simulate(); this.draw(); this.ticks++;
      if (this.ticks === 180) this.fit();
      if (this.ticks >= 320) this.notify();
      this.start();
    });
  }
  setPaused(paused) { this.paused = paused; if (paused) this.stop(); else { this.ticks = 0; this.start(); } this.notify(); }
  simulate() {
    const nodes = this.nodes;
    for (const node of nodes) { node.vx -= node.x * .0008; node.vy -= node.y * .0008; }
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j]; let dx = b.x - a.x, dy = b.y - a.y;
      if (dx === 0 && dy === 0) { dx = .01; dy = .01; }
      const distance = Math.max(15, Math.hypot(dx, dy));
      const force = Math.min(2.5, 650 / (distance * distance));
      a.vx -= dx / distance * force; a.vy -= dy / distance * force;
      b.vx += dx / distance * force; b.vy += dy / distance * force;
    }
    for (const { a, b } of this.edges) {
      const dx = b.x - a.x, dy = b.y - a.y, distance = Math.max(1, Math.hypot(dx, dy));
      const force = (distance - 80) * .008;
      a.vx += dx / distance * force; a.vy += dy / distance * force;
      b.vx -= dx / distance * force; b.vy -= dy / distance * force;
    }
    for (const node of nodes) {
      if (this.drag?.node === node) { node.vx = 0; node.vy = 0; continue; }
      node.vx *= .78; node.vy *= .78;
      node.x += Math.max(-5, Math.min(5, node.vx)); node.y += Math.max(-5, Math.min(5, node.vy));
    }
  }
  fit() {
    if (!this.nodes.length) return;
    const minX = Math.min(...this.nodes.map(n => n.x - n.width / 2)), maxX = Math.max(...this.nodes.map(n => n.x + n.width / 2));
    const minY = Math.min(...this.nodes.map(n => n.y)), maxY = Math.max(...this.nodes.map(n => n.y));
    this.zoom = Math.max(.15, Math.min(1.5, (this.width - 100) / Math.max(maxX - minX, 200), (this.height - 150) / Math.max(maxY - minY, 200)));
    this.offset = { x: -(minX + maxX) / 2 * this.zoom, y: -(minY + maxY) / 2 * this.zoom - 6 };
    this.draw();
  }
  zoomBy(factor) { this.zoom = Math.min(4, Math.max(.1, this.zoom * factor)); this.draw(); }
  select(value) { this.selected = value; this.draw(); }
  point(event) {
    const bounds = this.canvas.getBoundingClientRect();
    return { x: (event.clientX - bounds.left - this.width / 2 - this.offset.x) / this.zoom,
      y: (event.clientY - bounds.top - this.height / 2 - this.offset.y) / this.zoom };
  }
  pointerDown(event) {
    if (event.button !== 0 || this.drag) return;
    const point = this.point(event);
    const node = [...this.nodes].reverse().find(n => !n.reaction && Math.abs(n.x - point.x) < n.width / 2 + 7 && Math.abs(n.y - point.y) < 22);
    this.drag = { node, pointer: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    this.canvas.setPointerCapture(event.pointerId);
  }
  pointerMove(event) {
    if (!this.drag || this.drag.pointer !== event.pointerId) return;
    const dx = event.clientX - this.drag.x, dy = event.clientY - this.drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) this.drag.moved = true;
    if (this.drag.node) { const p = this.point(event); this.drag.node.x = p.x; this.drag.node.y = p.y; }
    else { this.offset.x += dx; this.offset.y += dy; }
    this.drag.x = event.clientX; this.drag.y = event.clientY;
    this.draw();
  }
  pointerUp(event) {
    if (!this.drag || this.drag.pointer !== event.pointerId) return;
    if (this.drag.node && !this.drag.moved) this.onSelect?.(this.drag.node.label);
    this.drag = null; this.canvas.releasePointerCapture(event.pointerId);
    this.ticks = 0; this.start();
  }
  draw() {
    if (!this.width || !this.height) return;
    const ctx = this.ctx;
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0); ctx.clearRect(0, 0, this.width, this.height);
    ctx.fillStyle = '#29414a';
    for (let x = 22; x < this.width; x += 24) for (let y = 20; y < this.height; y += 24) { ctx.beginPath(); ctx.arc(x, y, .65, 0, Math.PI * 2); ctx.fill(); }
    ctx.translate(this.width / 2 + this.offset.x, this.height / 2 + this.offset.y); ctx.scale(this.zoom, this.zoom);
    for (const edge of this.edges) {
      ctx.beginPath(); ctx.strokeStyle = COLORS[edge.role];
      ctx.globalAlpha = this.selected ? (edge.a.label === this.selected || edge.b.label === this.selected ? 1 : .2) : .65;
      ctx.lineWidth = edge.role === 'catalyst' ? 1.4 : 1.1;
      ctx.setLineDash(edge.role === 'catalyst' ? [5, 4] : []);
      ctx.moveTo(edge.a.x, edge.a.y); ctx.lineTo(edge.b.x, edge.b.y); ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.setLineDash([]);
    for (const node of this.nodes) {
      const selected = node.label && node.label === this.selected;
      if (selected) { ctx.beginPath(); ctx.strokeStyle = '#f4c580'; ctx.lineWidth = 2; ctx.roundRect(node.x - node.width / 2 - 5, node.y - 20, node.width + 10, 40, 10); ctx.stroke(); }
      ctx.beginPath();
      if (node.reaction) { ctx.moveTo(node.x, node.y - 5); ctx.lineTo(node.x + 5, node.y); ctx.lineTo(node.x, node.y + 5); ctx.lineTo(node.x - 5, node.y); ctx.closePath(); }
      else if (node.food) ctx.arc(node.x, node.y, node.width / 2, 0, Math.PI * 2);
      else ctx.roundRect(node.x - node.width / 2, node.y - 14, node.width, 28, 6);
      ctx.fillStyle = node.reaction ? '#9fb5bc' : node.present ? '#a1e7c1' : '#142f3a';
      ctx.strokeStyle = node.present ? '#caf5dc' : '#8da9b3'; ctx.lineWidth = 1.2;
      ctx.setLineDash(!node.present && !node.reaction ? [3, 3] : []); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
      if (node.food) { ctx.beginPath(); ctx.arc(node.x, node.y, node.width / 2 + 3, 0, Math.PI * 2); ctx.strokeStyle = '#7cbda1'; ctx.lineWidth = .7; ctx.stroke(); }
      if (!node.reaction) { ctx.fillStyle = node.present ? '#12392c' : '#d2e2e8'; ctx.font = '12px ui-monospace, Consolas, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(node.label, node.x, node.y + .5); }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
}
