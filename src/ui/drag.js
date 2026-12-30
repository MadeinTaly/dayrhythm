// Pointer + keyboard editing of slot start times. Arithmetic only while dragging; one rAF per frame.
import { parseTime, formatTime } from '../core/time.js';
import { moveBoundary, pushBoundary, sortSlots, boundaryBounds, slotRanges } from '../core/slots.js';
import { buildLayout } from './layout.js';
import { nameOf } from './render/track.js';

export function attachDrag(el) {
  const wrap = el._$.trackwrap;
  wrap.addEventListener('pointerdown', (e) => onDown(el, e));
  wrap.addEventListener('click', (e) => onClick(el, e));
  wrap.addEventListener('keydown', (e) => onKey(el, e));
  // an edge grabbed after a still press sits where the page may pan: keep the finger on the edge
  wrap.addEventListener('touchmove', (e) => { if (el._drag && el._drag.held && e.cancelable) e.preventDefault(); }, { passive: false });
}

const handleOf = (e) => (e.target.closest ? e.target.closest('[data-handle]') : null);

function setFlex(node, dur) {
  if (!node) return;
  node.style.flex = `${Math.max(0, dur)} 1 0`;
  if (dur <= 0) node.dataset.zero = ''; else delete node.dataset.zero;
}

/** Day and layout context of the track a handle belongs to (week rows have one track per day). */
function trackCtx(el, h) {
  const track = h.parentElement;
  const rowDay = track && track.dataset.rowDay;
  if (rowDay && el._rows && el._rows.has(rowDay)) return { day: rowDay, track, ...el._rows.get(rowDay) };
  return { day: el.weekMode ? el._sel : null, track: el._$.track, layout: el._layout, pieceEls: el._pieceEls, segEls: el._segEls };
}

/** Move (or push, if enabled) the start of slot `id`. */
export function shift(el, slots, id, minutes, cyclic) {
  const o = { snap: el._snap, minGap: el._minGap, cyclic };
  return el.cfg.push === false ? moveBoundary(slots, id, minutes, o) : pushBoundary(slots, id, minutes, o);
}

/** Card meant by a tap at `pos`: the nearest of those hidden under the touch zones of their own edges, else the one under it. */
export function tapped(cards, pos, reach = 22) {
  const far = (c) => Math.abs((c.from + c.to) / 2 - pos);
  const thin = cards.filter((c) => c.to - c.from < 2 * reach && far(c) <= reach).sort((a, b) => far(a) - far(b))[0];
  return thin || cards.find((c) => pos >= c.from && pos <= c.to);
}

/** A press on an edge that moved nothing is meant for a slot: hand it to that slot's own button. */
function onClick(el, e) {
  const h = handleOf(e);
  if (!h || 'dial' in h.dataset || el._dragged) return;
  const horiz = h.parentElement.dataset.orient === 'horizontal';
  const cards = [...h.parentElement.querySelectorAll('[data-piece]:not([data-zero])')].map((node) => {
    const r = node.getBoundingClientRect();
    return horiz ? { node, from: r.left, to: r.right } : { node, from: r.top, to: r.bottom };
  });
  const card = tapped(cards, horiz ? e.clientX : e.clientY);
  const b = card && card.node.querySelector('[data-open]');
  if (b) b.click();
}

function onDown(el, e) {
  const h = handleOf(e);
  if (!h || h.hasAttribute('data-alias') || 'dial' in h.dataset || (e.button && e.button > 0) || el._drag) return;
  if (el._hold) el._hold();
  el._dragged = false;
  const hold = +el.cfg.touchHold;
  const touch = e.pointerType === 'touch';
  const vertical = h.parentElement && h.parentElement.dataset.orient === 'vertical';
  const grip = e.target.closest && e.target.closest('.dr-handle-grip');
  // Touch across a vertical track, off the grip: the page scrolls on that same axis, so the edge moves only after
  // a still press and a swipe that lands on it scrolls the page.
  const still = touch && vertical && !grip && hold > 0;
  const at = { pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY, preventDefault() {} };
  if (!still) e.preventDefault();
  try { h.setPointerCapture(e.pointerId); } catch (err) { /* synthetic events */ }
  let timer = 0;
  const stop = () => {
    clearTimeout(timer);
    h.removeEventListener('pointermove', move);
    h.removeEventListener('pointerup', stop);
    h.removeEventListener('pointercancel', stop);
    el._hold = null;
  };
  const start = () => { stop(); return h.isConnected && !el._drag ? startDrag(el, at, h) : null; };
  // a trembling finger or mouse is a tap, not a drag
  const move = (ev) => {
    if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) <= (touch ? 10 : 3)) {
      if (still) { at.clientX = ev.clientX; at.clientY = ev.clientY; }
      return;
    }
    if (still) { stop(); return; }
    const follow = start();
    if (follow) follow(ev);
  };
  if (still) timer = setTimeout(() => { start(); if (el._drag) el._drag.held = true; }, hold);
  el._hold = stop;
  h.addEventListener('pointermove', move);
  h.addEventListener('pointerup', stop);
  h.addEventListener('pointercancel', stop);
}

/** Returns what follows the pointer, for the move that started the drag. */
function startDrag(el, e, h) {
  const id = h.dataset.slotId;
  const weekly = el.weekMode;
  const ctx = trackCtx(el, h);
  const slots = sortSlots(el._slotsOf(ctx.day));
  const idx = slots.findIndex((s) => s.id === id);
  if (idx < 0) return null;
  e.preventDefault();
  const track = ctx.track;
  const frozen = !weekly && idx === 0 && el.cfg.origin !== 'midnight';
  let handle = h;
  if (frozen) {
    el._frozen = true;
    el._renderTrack({ frozen: true });
    ctx.layout = el._layout; ctx.pieceEls = el._pieceEls; ctx.segEls = el._segEls;
    handle = track.querySelector(`[data-handle][data-slot-id="${CSS.escape(id)}"]:not([data-alias])`) || h;
  }
  const horiz = track.dataset.orient === 'horizontal';
  const carry = ctx.layout.pieces.find((p) => p.kind === 'carry');
  const keys = ctx.layout.pieces.map((p) => p.key);
  const st = {
    id, weekly, day: ctx.day, ctx, slots0: slots, base: el._value, frozen, handle, horiz, keys,
    opts: weekly ? { cyclic: false, carry: carry && carry.slot } : { cyclic: true, origin: el.cfg.origin === 'midnight' ? 'midnight' : 'first' },
    origin: ctx.layout.origin, pos: horiz ? e.clientX : e.clientY,
    startMin: parseTime(slots[idx].time), cur: parseTime(slots[idx].time), raf: 0,
    durs: new Map(ctx.layout.pieces.map((p) => [p.key, p.dur])),
    alias: frozen ? track.querySelector('[data-handle][data-alias]') : null,
    last: null, live: el._value,
  };
  measure(st);
  st.grab = st.pos - edgePixel(st, st.durs, 'main:' + id);
  el._drag = st;
  el._dragged = true;
  el._liveBase = el._value;
  el._$.root.dataset.dragging = '';
  handle.dataset.dragging = '';
  try { handle.setPointerCapture(e.pointerId); } catch (err) { /* synthetic events */ }
  const move = (ev) => {
    st.pos = horiz ? ev.clientX : ev.clientY;
    if (!st.raf) st.raf = requestAnimationFrame(() => frame(el, st));
  };
  const up = (ev) => end(ev.type === 'pointercancel');
  const end = (cancel) => {
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', up);
    handle.removeEventListener('pointercancel', up);
    handle.removeEventListener('lostpointercapture', lost);
    finish(el, st, cancel);
  };
  st.end = end;
  const lost = () => { if (el._drag === st) end(false); };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', up);
  handle.addEventListener('pointercancel', up);
  handle.addEventListener('lostpointercapture', lost);
  return move;
}

const sizeOf = (st, r) => (st.horiz ? r.width : r.height);
const startOf = (st, r) => (st.horiz ? r.left : r.top);

/** The track is the whole axis (cards flex by duration, handles overlay it): its rect is all the geometry a drag needs. */
function measure(st) {
  const r = st.ctx.track.getBoundingClientRect();
  st.t0 = startOf(st, r);
  st.size = sizeOf(st, r);
}

const totalOf = (st, durs) => st.keys.reduce((s, k) => s + Math.max(0, durs.get(k) || 0), 0);

/** Screen position of the handle in front of card `key` for these durations. */
function edgePixel(st, durs, key) {
  let before = 0;
  for (const k of st.keys) { if (k === key) break; before += Math.max(0, durs.get(k) || 0); }
  const total = totalOf(st, durs);
  return st.t0 + (total ? (st.size * before) / total : 0);
}

/** Result of dragging to axis minute `a` (0..1440 from the origin): slots, minutes, durations, edge pixel. */
function candidate(el, st, a) {
  let target = st.origin + a;
  if (st.frozen && target >= 1440) target -= 1440;
  const r = shift(el, st.slots0, st.id, target, !st.weekly);
  const durs = st.frozen ? frozenDurs(st, r.slots, r.minutes) : new Map(buildLayout(r.slots, st.opts).pieces.map((p) => [p.key, p.dur]));
  const key = st.frozen && r.minutes < st.origin ? 'tail-end' : 'main:' + st.id;
  return { r, durs, px: edgePixel(st, durs, key) };
}

/** The time whose edge lands under the finger (the edge pixel grows with the time: binary search). */
function solve(el, st) {
  const goal = st.pos - st.grab;
  let lo = 0, hi = 1440, best = candidate(el, st, lo), bestErr = Math.abs(best.px - goal);
  for (let i = 0; i < 16 && hi - lo > 0.5; i++) {
    const mid = (lo + hi) / 2, c = candidate(el, st, mid), err = Math.abs(c.px - goal);
    if (err < bestErr) { best = c; bestErr = err; }
    if (c.px < goal) lo = mid; else hi = mid;
  }
  const end = candidate(el, st, hi);
  if (Math.abs(end.px - goal) < bestErr) best = end;
  return best;
}

/** Piece durations with the dragged slot at `v` (frozen: fixed axis origin, see layout.js). */
function frozenDurs(st, slots, v) {
  const O = st.origin;
  const keys = ['tail', ...slots.map((s) => 'main:' + s.id), 'tail-end'];
  const at = [0, v >= O ? v - O : 0, ...slots.slice(1).map((s) => parseTime(s.time) - O), v < O ? v - O + 1440 : 1440, 1440];
  return new Map(keys.map((k, i) => [k, at[i + 1] - at[i]]));
}

function frame(el, st) {
  st.raf = 0;
  if (el._drag !== st) return;
  const cyclic = !st.weekly;
  const { r, durs } = solve(el, st);
  if (r.minutes === st.cur && st.last) return;
  st.cur = r.minutes;
  st.last = r.slots;
  const time = el.fmt(r.minutes);
  st.durs = durs;
  for (const [k, v] of durs) { setFlex(st.ctx.pieceEls.get(k), v); setFlex(st.ctx.segEls && st.ctx.segEls.get(k), v); }
  const ranges = slotRanges(r.slots, { cyclic });
  for (const rg of ranges) {
    const card = st.ctx.pieceEls.get('main:' + rg.slot.id);
    if (!card) continue;
    for (const n of card.querySelectorAll('[data-dr="time"],[data-dr="start"]')) n.textContent = el.fmt(rg.start);
    for (const n of card.querySelectorAll('[data-dr="end"]')) n.textContent = el.fmt(rg.end % 1440);
    const h = st.ctx.track.querySelector(`[data-handle][data-slot-id="${CSS.escape(rg.slot.id)}"]:not([data-alias])`);
    if (h) { h.setAttribute('aria-valuenow', rg.start); h.setAttribute('aria-valuetext', el.fmt(rg.start)); }
  }
  if (st.frozen) {
    const early = r.minutes < st.origin;
    if (early) st.handle.dataset.hide = ''; else delete st.handle.dataset.hide;
    if (st.alias) { if (early) st.alias.dataset.dragging = ''; else delete st.alias.dataset.dragging; }
    const b = (early ? st.alias : st.handle);
    const bub = b && b.querySelector('.dr-handle-time');
    if (bub) bub.textContent = time;
  } else {
    const bub = st.handle.querySelector('.dr-handle-time');
    if (bub) bub.textContent = time;
  }
  st.live = el._withDay(st.day, r.slots);
  el._live(st.live, { source: 'drag', id: st.id, ...(st.day ? { day: st.day } : {}) });
}

function finish(el, st, cancel) {
  if (el._drag !== st) return;
  if (st.raf) { cancelAnimationFrame(st.raf); st.raf = 0; }
  delete el._$.root.dataset.dragging;
  el._drag = null;
  el._frozen = false;
  el._liveBase = null;
  // a value the app set meanwhile stays
  if (el._value === st.live) el._value = st.base;
  el._syncForm();
  if (st.day && el._sel !== st.day) el.selectDay(st.day);
  if (cancel || st.cur === st.startMin) { el._schedule('data'); return; }
  const cyclic = !st.weekly;
  const ok = el._edit(st.day, (slots) => ({ slots: shift(el, slots, st.id, st.cur, cyclic).slots }), { source: 'drag', id: st.id });
  if (ok) {
    const s = el._locate(st.id);
    el._say(el.t('moved', { name: s ? nameOf(el, s.slot, st.slots0.findIndex((x) => x.id === st.id)) : '', time: el.fmt(st.cur) }));
  } else el._schedule('data');
}

function onKey(el, e) {
  const h = handleOf(e);
  if (!h || h.hasAttribute('data-alias')) return;
  const snap = el._snap;
  const id = h.dataset.slotId;
  const weekly = el.weekMode;
  const { day } = trackCtx(el, h);
  const slots = sortSlots(el._slotsOf(day));
  const s = slots.find((x) => x.id === id);
  if (!s) return;
  const cur = parseTime(s.time);
  const cyclic = !weekly;
  const b = boundaryBounds(slots, id, { minGap: el._minGap, cyclic });
  const big = e.shiftKey ? 60 : snap;
  let target = null;
  switch (e.key) {
    case 'ArrowLeft': case 'ArrowDown': target = cur - big; break;
    case 'ArrowRight': case 'ArrowUp': target = cur + big; break;
    case 'PageUp': target = cur + 60; break;
    case 'PageDown': target = cur - 60; break;
    case 'Home': target = b.lo; break;
    case 'End': target = b.hi; break;
    default: return;
  }
  e.preventDefault();
  const r = shift(el, slots, id, target, cyclic);
  if (r.minutes === cur) { el._refuse('min-gap', id); return; }
  el._focusHandle = id;
  if (day && el._sel !== day) el.selectDay(day);
  const ok = el._edit(day, (list) => ({ slots: shift(el, list, id, r.minutes, cyclic).slots }), { source: 'keyboard', id });
  if (ok) {
    const now = Date.now();
    if (!el._lastMoveSay || now - el._lastMoveSay > 400) {
      el._lastMoveSay = now;
      el._say(el.t('moved', { name: nameOf(el, s, slots.indexOf(s)), time: formatTime(r.minutes, { format: el.cfg.timeFormat }) }));
    }
  }
}
