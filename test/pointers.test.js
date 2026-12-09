import {Pointers} from '../lib/pointers.js';
import test from 'node:test';

class Counted {
  constructor() {
    this.id = Counted.count++;
  }

  /**
   * @param {string} event
   * @param {number} extra
   * @returns
   */
  count(event, extra) {
    return [event, this.id + extra];
  }
}
Counted.count = 0;

test('create', t => {
  const p = new Pointers();
  t.assert.ok(p);
});

test('add-remove', t => {
  const p = new Pointers();
  const d = new Counted();
  const i0 = p.add(d);
  const i1 = p.add(new Counted());
  const i2 = p.add(new Counted());
  t.assert.equal(i0, 0);
  t.assert.equal(i1, 1);
  t.assert.equal(i2, 2);
  p.remove(i1);
  t.assert.equal(p.size, 3);
  t.assert.ok(!p.get(1));
  t.assert.ok(!p.get(i1));
  // @ts-ignore
  t.assert.equal(p.get(i0)?.id, d.id);
  t.assert.deepEqual(p.available, 1);
  t.assert.equal(p.add(new Counted()), 1);

  p.remove(1);
  t.assert.throws(() => p.remove(1));
  t.assert.throws(() => p.remove(10001));
});

test('call', t => {
  const p = new Pointers();
  const c = new Counted();
  const i = p.add(c);
  const f = p.call.bind(p, 'count', 'counted');
  t.assert.deepEqual(f(i, i), ['counted', c.id + i]);
});

test('bad call', t => {
  const p = new Pointers();
  t.assert.equal(p.get(0), undefined);
  t.assert.throws(() => p.call('count', 'counted', 0));
  p.add(new Counted());
  t.assert.throws(() => p.call('mumps', 'mump', 0));
});
