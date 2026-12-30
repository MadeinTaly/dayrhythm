// The element in a real browser. Every test runs on the source and on the minified bundle, whose
// mangled private names have broken editing before. Only public API and DOM are used here.
import { describe, test, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { findChrome, launch } from './harness.mjs';

const chrome = findChrome();
if (!chrome && process.env.CI) throw new Error('Chrome is required on CI: set CHROME_PATH');

const DAY = [{ id: 'a', time: '06:00', model: 'on' }, { id: 'b', time: '12:00', model: 'off' }, { id: 'c', time: '18:00', model: 'on' }];
const handle = (id) => `[data-handle][data-slot-id="${id}"]:not([data-alias])`;

// one browser each, side by side
describe('element', { concurrency: 2 }, () => ['/src/index.js', '/dist/dayrhythm.min.js'].forEach((lib) => {
  describe(lib, { concurrency: 1, skip: chrome ? false : 'Chrome not found, set CHROME_PATH' }, () => {
    let browser, page;
    before(async () => { browser = await launch(chrome); });
    after(() => browser && browser.close());
    beforeEach(async () => { page = await browser.open(lib); }, { timeout: 15000 });
    afterEach(() => page.close());

    /** Presses the handle of slot `id` and moves it by `hours` along the horizontal axis. */
    const grab = async (id, hours) => {
      const from = await page.center(handle(id));
      const hour = await page.run(() => window.$('[data-part="track"]').getBoundingClientRect().width / 24);
      const to = { x: from.x + hours * hour, y: from.y };
      await page.down(from);
      await page.move({ x: (from.x + to.x) / 2, y: from.y });
      await page.move(to);
      return to;
    };
    const drag = async (id, hours) => page.up(await grab(id, hours));

    // ---------------------------------------------------------------- drag
    test('drag: live input events, then one change from the original value', async () => {
      await page.run((v) => window.mount({}, v), DAY);
      const at = await grab('b', 2);
      const live = await page.run(() => ({ inputs: window.events('input').length, changes: window.events('change').length, now: window.times(window.el.value) }));
      assert.ok(live.inputs >= 1);
      assert.equal(live.changes, 0);
      assert.equal(live.now, '06:00 14:00 18:00');
      await page.up(at);
      const r = await page.run(() => window.events('change').map((e) => ({ source: e.detail.source, id: e.detail.id, value: window.times(e.detail.value), previous: window.times(e.detail.previous) })));
      assert.deepEqual(r, [{ source: 'drag', id: 'b', value: '06:00 14:00 18:00', previous: '06:00 12:00 18:00' }]);
    });

    test('drag: pushes the neighbour, or stops at it with push off', async () => {
      await page.run((v) => window.mount({ minGap: 30 }, v), DAY);
      await drag('b', 7);
      assert.equal(await page.run(() => window.times(window.el.value)), '06:00 19:00 19:30');
      await page.run((v) => window.mount({ minGap: 30, push: false }, v), DAY);
      await drag('b', 7);
      assert.equal(await page.run(() => window.times(window.el.value)), '06:00 17:30 18:00');
    });

    test('drag: the first slot, whose edge is the start of the axis', async () => {
      await page.run((v) => window.mount({}, v), DAY);
      await drag('a', 2);
      assert.equal(await page.run(() => window.times(window.el.value)), '08:00 12:00 18:00');
    });

    test('a press on an edge that moves nothing opens a slot and changes no time', async () => {
      await page.run((v) => window.mount({}, v), DAY);
      const p = await page.center(handle('b'));
      await page.down(p);
      await page.up(p);
      assert.deepEqual(await page.run(() => [window.times(window.el.value), window.events('input').length, window.events('change').length, !!window.$('dialog[open]')]), ['06:00 12:00 18:00', 0, 0, true]);
    });

    test('a slot thinner than the touch zone of its edges opens', async () => {
      await page.run((v) => window.mount({}, v), [DAY[0], { id: 'thin', time: '11:30', model: 'on' }, DAY[1]]);
      const p = await page.center('.dr-slot[data-piece="main:thin"]');
      await page.down(p);
      await page.up(p);
      assert.deepEqual(await page.run(() => window.events('slotopen').map((e) => e.detail.id)), ['thin']);
    });

    test('drag: still works after a rebuild or a move in the DOM interrupted the previous one', async () => {
      for (const interrupt of ['config', 'reconnect']) {
        await page.run((v) => window.mount({}, v), DAY);
        const at = await grab('b', 1);
        await page.run(async (how) => {
          if (how === 'config') window.el.theme = 'flat';
          else { const e = window.el; e.remove(); document.body.append(e); }
          await window.settle();
        }, interrupt);
        await page.up(at);
        await page.run((v) => { window.el.value = v; return window.settle(); }, DAY);
        await drag('b', 2);
        assert.equal(await page.run(() => window.times(window.el.value)), '06:00 14:00 18:00', interrupt);
      }
    });

    test('drag: a value set by the app meanwhile wins over the drag', async () => {
      await page.run((v) => window.mount({}, v), DAY);
      const at = await grab('b', 1);
      await page.run(() => { window.el.value = [{ id: 'n', time: '09:00', model: 'on' }]; return window.settle(); });
      await page.up(at);
      assert.equal(await page.run(() => window.times(window.el.value)), '09:00');
      // from inside the input handler, as a controlled component does
      await page.run((v) => window.mount({}, v, (e) => e.addEventListener('input', () => { e.value = [{ id: 'n', time: '10:00', model: 'on' }]; }, { once: true })), DAY);
      await drag('b', 1);
      assert.equal(await page.run(() => window.times(window.el.value)), '10:00');
    });

    test('drag: a cancelled pointer restores the value, on the strip and on the dial', async () => {
      for (const layout of ['strip', 'dial']) {
        const r = await page.run(async (v, l) => {
          await window.mount({ layout: l }, v);
          const h = window.$('[data-handle][data-slot-id="b"]:not([data-alias])');
          const b = h.getBoundingClientRect();
          const fire = (type, d) => h.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, pointerId: 7, clientX: b.x + b.width / 2 + d, clientY: b.y + b.height / 2 - d }));
          fire('pointerdown', 0);
          fire('pointermove', 60);
          await window.settle();
          const live = window.times(window.el.value);
          fire('pointercancel', 60);
          await window.settle();
          return { moved: live !== '06:00 12:00 18:00', value: window.times(window.el.value), changes: window.events('change').length };
        }, DAY, layout);
        assert.deepEqual(r, { moved: true, value: '06:00 12:00 18:00', changes: 0 }, layout);
      }
    });

    test('drag: on a vertical track a finger scrolls, unless it holds still first', async () => {
      const touch = (hold) => page.run(async (v, sel, wait) => {
        await window.mount({ orientation: 'vertical', touchHold: 60 }, v);
        const h = window.$(sel);
        const r = h.getBoundingClientRect();
        const fire = (type, dy) => h.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, pointerId: 7, pointerType: 'touch', clientX: r.x + 2, clientY: r.y + r.height / 2 + dy }));
        const hour = window.$('[data-part="track"]').getBoundingClientRect().height / 24;
        fire('pointerdown', 0);
        await new Promise((ok) => setTimeout(ok, wait));
        fire('pointermove', hour * 2);
        await window.settle();
        fire('pointerup', hour * 2);
        await window.settle();
        return window.times(window.el.value);
      }, DAY, handle('b'), hold);
      assert.equal(await touch(0), '06:00 12:00 18:00');
      assert.equal(await touch(150), '06:00 14:00 18:00');
    });

    test('keyboard: arrows, Shift and Home move the edge and focus stays on it', async () => {
      await page.run((v, sel) => window.mount({ snap: 15 }, v).then(() => window.$(sel).focus()), DAY, handle('b'));
      await page.key('ArrowRight');
      assert.equal(await page.run(() => window.el.value[1].time), '12:15');
      await page.key('ArrowLeft', 8);
      assert.equal(await page.run(() => window.el.value[1].time), '11:15');
      await page.key('Home');
      const r = await page.run(() => ({ time: window.el.value[1].time, focus: window.el.shadowRoot.activeElement.dataset.slotId, now: window.el.shadowRoot.activeElement.getAttribute('aria-valuenow') }));
      assert.deepEqual(r, { time: '06:15', focus: 'b', now: '375' });
    });

    test('locked and readonly slots offer no way to edit', async () => {
      const r = await page.run(async (v) => {
        const count = () => window.$$('[data-handle]:not([data-alias])').length;
        await window.mount({}, [v[0], { ...v[1], locked: true }, v[2]]);
        const locked = { handles: count(), moved: window.el.moveSlot('b', '13:00'), removed: window.el.removeSlot('b'), reasons: window.events('slotinvalid').map((e) => e.detail.reason) };
        await window.mount({ readonly: true }, v);
        window.el.openEditor('b');
        return { locked, readonly: { handles: count(), open: window.$('dialog').open, add: !!window.$('[data-part="add"]') } };
      }, DAY);
      assert.deepEqual(r.locked, { handles: 2, moved: false, removed: false, reasons: ['locked', 'locked'] });
      assert.deepEqual(r.readonly, { handles: 0, open: false, add: false });
    });

    // ---------------------------------------------------------------- editor
    test('editor: opens from the card, picks a model, removes the slot', async () => {
      await page.run((v) => window.mount({}, v), DAY);
      const r = await page.run(async () => {
        window.$('button[data-open="b"]').click();
        const open = window.$('dialog').open;
        window.$('[data-model="on"]').click();
        await window.settle();
        const model = window.el.getSlot('b').model;
        window.$('dialog [part~="button-danger"]').click();
        await window.settle();
        return { open, model, after: window.times(window.el.value), closed: !window.$('dialog').open, log: window.log.map((x) => x.type + ':' + (x.detail.source || x.detail.id)) };
      });
      assert.deepEqual(r, { open: true, model: 'on', after: '06:00 18:00', closed: true, log: ['slotopen:b', 'change:model', 'change:remove', 'slotclose:b'] });
    });

    test('editor: a refused time shows the error and restores the field', async () => {
      const r = await page.run(async (v) => {
        await window.mount({ minGap: 30 }, v);
        window.el.openEditor('b');
        const inp = window.$('dialog input[type="time"]');
        const set = (t) => { inp.value = t; inp.dispatchEvent(new Event('change', { bubbles: true })); return { shown: inp.value, error: !window.$('dialog [role="alert"]').hidden, value: window.times(window.el.value) }; };
        return [set('18:00'), set('17:45'), set('20:00')];
      }, DAY);
      assert.deepEqual(r, [
        { shown: '12:00', error: true, value: '06:00 12:00 18:00' },
        { shown: '12:00', error: true, value: '06:00 12:00 18:00' },
        { shown: '20:00', error: false, value: '06:00 18:00 20:00' },
      ]);
    });

    test('editor: a name typed and confirmed is one change; Escape keeps value and events consistent', async () => {
      for (const key of ['Enter', 'Escape']) {
        await page.run(async (v) => { await window.mount({}, v); window.el.openEditor('b'); window.$('dialog input[type="text"]').focus(); }, DAY);
        await page.type('Lunch');
        await page.key(key);
        if (key === 'Enter') await page.key('Escape');
        const r = await page.run(() => ({ open: window.$('dialog').open, label: window.el.getSlot('b').label, changes: window.events('change').map((e) => [e.detail.previous[1].label, e.detail.value[1].label]) }));
        assert.equal(r.open, false, key);
        assert.equal(r.label, 'Lunch', key);
        assert.deepEqual(r.changes, [[null, 'Lunch']], key);
      }
    });

    test('editor: moving a slider streams input and commits once', async () => {
      const r = await page.run(async () => {
        const models = [{ id: 'heat', label: 'Heat', fields: [{ key: 'temp', type: 'range', min: 5, max: 30, step: 0.5, default: 20 }] }];
        await window.mount({ models }, [{ id: 'a', time: '06:00', model: 'heat' }, { id: 'b', time: '12:00', model: 'heat' }]);
        window.el.openEditor('a');
        const inp = window.$('dialog input[type="range"]');
        for (const v of [21, 22, 23]) { inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); }
        const live = window.el.getSlot('a').values.temp;
        inp.dispatchEvent(new Event('change', { bubbles: true }));
        return { live, inputs: window.events('input').length, changes: window.events('change').map((e) => [e.detail.previous[0].values.temp, e.detail.value[0].values.temp]) };
      });
      assert.deepEqual(r, { live: 23, inputs: 3, changes: [[20, 23]] });
    });

    // ---------------------------------------------------------------- week
    test('week: editing a day linked to a saved day detaches only that day', async () => {
      const r = await page.run(async (v) => {
        await window.mount({ days: [{ id: 'w', name: 'Work', slots: v }], day: 'mon' }, { week: { mon: { ref: 'w' }, tue: { ref: 'w' } } });
        window.el.moveSlot('b', '13:00');
        const d = window.events('change')[0].detail;
        return { detached: d.detached, day: d.day, mon: window.times(d.value.week.mon), tue: d.value.week.tue, saved: window.times(window.el.days[0].slots) };
      }, DAY);
      assert.deepEqual(r, { detached: true, day: 'mon', mon: '06:00 13:00 18:00', tue: { ref: 'w' }, saved: '06:00 12:00 18:00' });
    });

    test('week: deleting a saved day keeps its slots on the days that used it', async () => {
      const r = await page.run(async (v) => {
        await window.mount({ days: [{ id: 'w', name: 'Work', slots: v }], day: 'mon' }, { week: { mon: { ref: 'w' }, tue: { ref: 'w' } } });
        window.$('[data-part="preset-delete"]').click();
        await window.settle();
        window.$('[part~="button-danger"]').click();
        await window.settle();
        const w = window.el.value.week;
        const ids = [...w.mon, ...w.tue].map((s) => s.id);
        return { days: window.el.days.length, mon: window.times(w.mon), tue: window.times(w.tue), unique: new Set(ids).size };
      }, DAY);
      assert.deepEqual(r, { days: 0, mon: '06:00 12:00 18:00', tue: '06:00 12:00 18:00', unique: 6 });
    });

    test('week: copy dialog copies to the ticked days with new ids', async () => {
      const r = await page.run(async (v) => {
        await window.mount({ day: 'mon', firstDay: 'mon' }, { week: { mon: v, sun: [v[0]] } });
        window.$('[data-part="week-copy"]').click();
        window.$('dialog [data-part="toolbar"] button').click(); // weekdays
        window.$('dialog [part~="button-primary"]').click();
        await window.settle();
        const w = window.el.value.week;
        return { fri: window.times(w.fri), sun: window.times(w.sun), sat: w.sat === undefined, ids: w.fri.some((s) => ['a', 'b', 'c'].includes(s.id)), source: window.events('change').map((e) => e.detail.source) };
      }, DAY);
      assert.deepEqual(r, { fri: '06:00 12:00 18:00', sun: '06:00', sat: true, ids: false, source: ['copy'] });
    });

    test('week: tabs follow the arrow keys and wrap; an empty day shows what carries over', async () => {
      await page.run((v) => window.mount({ day: 'sun', firstDay: 'mon' }, { week: { sun: v } }).then(() => window.$('[role="tab"][data-day="sun"]').focus()), DAY);
      await page.key('ArrowRight');
      const r = await page.run(() => ({ day: window.el.day, attr: window.el.getAttribute('day'), focus: window.el.shadowRoot.activeElement.dataset.day, carry: window.$('[data-piece="carry"]').dataset.slotId }));
      assert.deepEqual(r, { day: 'mon', attr: 'mon', focus: 'mon', carry: 'c' });
    });

    test('week rows: dragging in another row edits and selects that day', async () => {
      await page.run((v) => window.mount({ weekLayout: 'rows', day: 'mon' }, { week: { mon: [v[0]], wed: v.map((s) => ({ ...s, id: 'w' + s.id })) } }), DAY);
      const from = await page.center(handle('wb'));
      const hour = await page.run(() => window.$('[data-row-day="wed"]').getBoundingClientRect().width / 24);
      await page.down(from);
      await page.move({ x: from.x + 2 * hour, y: from.y });
      await page.up({ x: from.x + 2 * hour, y: from.y });
      const r = await page.run(() => ({ day: window.el.day, mon: window.times(window.el.value.week.mon), wed: window.times(window.el.value.week.wed) }));
      assert.deepEqual(r, { day: 'wed', mon: '06:00', wed: '06:00 14:00 18:00' });
    });

    // ---------------------------------------------------------------- value, config, data
    test('days set before connection survive, and a bad time in them does not block the editor', async () => {
      const r = await page.run(async (v) => {
        await window.mount({ day: 'mon' }, { week: { mon: { ref: 'w' } } }, (e) => { e.days = [{ id: 'w', name: 'Work', slots: [...v, { id: 'x', time: '7:5', model: 'on' }] }]; });
        window.el.openEditor('b');
        return { days: window.el.days.length, mon: window.times(window.el.getDay('mon')), open: window.$('dialog').open, errors: window.events('error').map((e) => e.detail.source) };
      }, DAY);
      assert.deepEqual(r, { days: 1, mon: '06:00 12:00 18:00', open: true, errors: ['load'] });
    });

    test('clock sync moves the now line without closing an open editor; a config value replaces the value', async () => {
      const r = await page.run(async (v) => {
        await window.mount({}, v);
        window.el.openEditor('b');
        const before = window.$('[data-part="now-line"]').style.left;
        window.el.clockOffset = 180;
        await window.settle();
        const out = { open: window.$('dialog').open, moved: window.$('[data-part="now-line"]').style.left !== before };
        window.el.configure({ value: [v[0]] });
        await window.settle();
        return { ...out, value: window.times(window.el.value) };
      }, DAY);
      assert.deepEqual(r, { open: true, moved: true, value: '06:00' });
    });

    test('attributes: JSON value, broken JSON is reported and the element still renders', async () => {
      const r = await page.run(async (v) => {
        document.body.innerHTML = '<div id="box"></div>';
        const errors = [];
        document.addEventListener('error', (e) => errors.push(e.detail.source));
        const make = async (value) => {
          const e = document.createElement('day-rhythm');
          e.setAttribute('value', value);
          document.querySelector('#box').replaceChildren(e);
          await window.settle();
          return [e.value.length, e.shadowRoot.querySelectorAll('[role="listitem"]').length];
        };
        return { good: await make(JSON.stringify(v)), bad: await make('[{oops'), errors };
      }, DAY);
      assert.deepEqual(r, { good: [3, 3], bad: [2, 2], errors: ['config'] });
    });

    test('orientation: follows the width from the first render', async () => {
      const r = await page.run(async (v) => {
        const orient = () => window.$('[data-part="track"]').dataset.orient;
        await window.mount({}, v);
        const wide = orient();
        window.el.style.width = '400px';
        await window.settle();
        return [wide, orient()];
      }, DAY);
      assert.deepEqual(r, ['horizontal', 'vertical']);
    });

    test('form: the value is submitted under its name, untouched or edited', async () => {
      const r = await page.run(async (v) => {
        const form = document.createElement('form');
        await window.mount({}, v, (e) => e.setAttribute('name', 'plan'));
        const read = () => window.times(JSON.parse(new FormData(form).get('plan') || '[]'));
        form.append(window.el);
        document.body.append(form);
        await window.settle();
        const untouched = read();
        window.el.moveSlot('b', '13:00');
        return [untouched, read()];
      }, DAY);
      assert.deepEqual(r, ['06:00 12:00 18:00', '06:00 13:00 18:00']);
    });

    test('events: native input/change of the inner fields never reach the page', async () => {
      const r = await page.run(async (v) => {
        await window.mount({}, v);
        const seen = [];
        for (const t of ['input', 'change']) document.addEventListener(t, (e) => seen.push([t, e instanceof CustomEvent]));
        window.el.openEditor('b');
        const inp = window.$('dialog input[type="text"]');
        inp.value = 'Lunch';
        for (const t of ['input', 'change']) inp.dispatchEvent(new Event(t, { bubbles: true, composed: true }));
        return seen;
      }, DAY);
      assert.deepEqual(r, [['input', true], ['change', true]]);
    });

    test('load: a failure shows retry, retry recovers, a late older answer is ignored', async () => {
      let hits = 0;
      page.api(() => (++hits === 1 ? [500, {}] : [200, [{ time: '09:00', model: 'on' }]]));
      const r = await page.run(async () => {
        const until = async (ok) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((x) => setTimeout(x, 20)); };
        await window.mount({ load: { url: '/api/plan' } });
        await until(() => window.$('[role="alert"] button'));
        const failed = window.events('error').map((e) => e.detail.source);
        window.$('[role="alert"] button').click();
        await until(() => window.times(window.el.value) === '09:00');
        const recovered = window.times(window.el.value);
        const answers = [];
        window.fetch = () => new Promise((ok) => answers.push((time) => ok(new Response(JSON.stringify([{ time, model: 'on' }])))));
        window.el.reloadData();
        window.el.reloadData();
        answers[1]('11:00');
        await window.settle();
        answers[0]('10:00');
        await window.settle();
        return { failed, recovered, last: window.times(window.el.value) };
      });
      assert.deepEqual(r, { failed: ['load'], recovered: '09:00', last: '11:00' });
    });

    test('storage: saved days round-trip through localStorage and HTTP; a failure is reported', async () => {
      const db = [];
      page.api((method, path, body) => {
        if (method === 'POST') { db.push({ id: 'n/1', ...JSON.parse(body) }); return [200, db[0]]; }
        if (method === 'DELETE') { if (path !== '/api/days/n%2F1') return [404, {}]; db.length = 0; return [204]; }
        return [200, db];
      });
      const r = await page.run(async (v) => {
        const wait = () => new Promise((x) => setTimeout(x, 150));
        const out = {};
        for (const [name, storage] of [['local', { type: 'local', key: 'k' }], ['http', { type: 'http', url: '/api/days/' }]]) {
          await window.mount({ storage }, v);
          await wait();
          window.$('[data-part="preset-save"]').click();
          const inp = window.$('dialog input');
          inp.value = 'Work';
          inp.dispatchEvent(new Event('input'));
          window.$('dialog [part~="button-primary"]').click();
          await wait();
          const saved = window.el.days.map((d) => d.name + ' ' + window.times(d.slots));
          window.$('[data-part="preset-delete"]').click();
          await window.settle();
          window.$('[part~="button-danger"]').click();
          await wait();
          out[name] = { saved, left: window.el.days.length, errors: window.events('error').length };
        }
        await window.mount({ storage: { list: () => Promise.reject(new Error('down')), save() {}, remove() {} } }, v);
        await wait();
        out.failure = window.events('error').map((e) => [e.detail.source, e.reason]);
        return out;
      }, DAY);
      const ok = { saved: ['Work 06:00 12:00 18:00'], left: 0, errors: 0 };
      assert.deepEqual(r, { local: ok, http: ok, failure: [['storage', 'down']] });
    });

    test('presets: applied with fresh ids, cancellable, a failure leaves the value alone', async () => {
      const r = await page.run(async (v) => {
        const presets = [{ id: 'p', label: 'Two', slots: [{ id: 'a', time: '08:00', model: 'on' }, { time: '20:00', model: 'off' }] }, { id: 'broken', label: 'Broken', slots: () => Promise.reject(new Error('nope')) }];
        await window.mount({ presets }, v);
        const click = async (id) => { window.$(`[data-preset="${id}"]`).click(); await window.settle(); return window.times(window.el.value); };
        const broken = await click('broken');
        const stop = (e) => e.preventDefault();
        window.el.addEventListener('dayselect', stop);
        const cancelled = await click('p');
        window.el.removeEventListener('dayselect', stop);
        return { broken, cancelled, applied: await click('p'), reused: window.el.value.some((s) => s.id === 'a'), errors: window.events('error').map((e) => e.detail.source), busy: window.$('[data-preset="broken"]').getAttribute('aria-busy') };
      }, DAY);
      assert.deepEqual(r, { broken: '06:00 12:00 18:00', cancelled: '06:00 12:00 18:00', applied: '08:00 20:00', reused: false, errors: ['preset'], busy: 'false' });
    });

    // ---------------------------------------------------------------- safety, render modes
    test('untrusted labels and icons cannot run code or load remote content', async () => {
      const r = await page.run(async () => {
        window.hacked = 0;
        const icon = '<svg viewBox="0 0 1 1" onload="hacked++"><script>hacked++</script><foreignObject><img src="x" onerror="hacked++"/></foreignObject><a href="javascript:hacked++"><path d="M0 0" onclick="hacked++" fill="url(http://x.test/a)"/></a><use href="http://x.test/b.svg#c"/></svg>';
        const evil = '<img src=x onerror="hacked++">';
        await window.mount({ models: [{ id: 'm', label: evil, icon }] }, [{ id: 'a', time: '06:00', model: 'm', label: evil }, { id: 'b', time: '12:00', model: 'm' }]);
        window.el.openEditor('a');
        await new Promise((x) => setTimeout(x, 100));
        const svgs = window.$$('svg');
        const attrs = svgs.flatMap((s) => [s, ...s.querySelectorAll('*')]).flatMap((n) => [...n.attributes].map((a) => a.name + '=' + a.value));
        return { hacked: window.hacked, drawn: svgs.length > 0 && !!window.$('svg path'), img: window.$$('img').length, bad: window.$$('svg script, svg foreignObject').length, attrs: attrs.filter((a) => /^on|x\.test|javascript/.test(a)), title: window.$('dialog h2').textContent === evil };
      });
      assert.deepEqual(r, { hacked: 0, drawn: true, img: 0, bad: 0, attrs: [], title: true });
    });

    test('light DOM and dial render the same slots and stay editable', async () => {
      const r = await page.run(async (v) => {
        await window.mount({ render: 'light' }, v);
        const light = { shadow: !!window.el.shadowRoot, cards: window.el.querySelectorAll('[role="listitem"]').length };
        window.el.querySelector('button[data-open="b"]').click();
        light.open = window.el.querySelector('dialog').open;
        await window.mount({ layout: 'dial' }, v);
        window.$('[data-handle][data-slot-id="b"]').focus();
        return { light, dial: window.$$('[data-handle]').length };
      }, DAY);
      assert.deepEqual(r, { light: { shadow: false, cards: 3, open: true }, dial: 3 });
      await page.key('ArrowRight');
      assert.equal(await page.run(() => window.times(window.el.value)), '06:00 12:05 18:00');
    });
  });
}));
