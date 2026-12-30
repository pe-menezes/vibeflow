// The rules of .vibeflow/specs/flat-expenses.md, by number. Run with: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../flat-expenses.html', import.meta.url), 'utf8');
const code = /<script id="rules">([\s\S]*?)<\/script>/.exec(page)[1];
const { readForm, readAmount, paymentsDue, balances, newestFirst, openStore, KEY } =
  new Function(code + '; return { readForm, readAmount, paymentsDue, balances, newestFirst, openStore, KEY };')();

const ALL = ['Nina', 'Theo', 'Mia'];
const paid = (payer, cents, sharers = ALL, date = '2026-12-30', what = 'Groceries') =>
  ({ kind: 'expense', what, cents, payer, sharers, date });
const due = entries => paymentsDue(entries).map(d => `${d.from} pays ${d.to} ${d.cents}`);

function memory() {
  const kept = new Map();
  return {
    getItem: key => (kept.has(key) ? kept.get(key) : null),
    setItem: (key, value) => { kept.set(key, value); },
    removeItem: key => { kept.delete(key); },
  };
}

const filled = { kind: 'expense', what: 'Groceries', amount: '60', payer: 'Nina', sharers: ALL, date: '2026-12-30' };

test('1, 2, 4: an expense needs a name, a payer, someone sharing and a date', () => {
  assert.deepEqual(readForm(filled), { errors: {}, entry: paid('Nina', 6000) });
  assert.deepEqual(Object.keys(readForm({ ...filled, payer: undefined }).errors), ['payer']);
  assert.deepEqual(Object.keys(readForm({ ...filled, what: '   ' }).errors), ['what']);
  assert.deepEqual(Object.keys(readForm({ ...filled, sharers: [] }).errors), ['sharers']);
  assert.deepEqual(Object.keys(readForm({ ...filled, date: '' }).errors), ['date']);
});

test('3: the amount takes a comma or a point and up to two decimals', () => {
  assert.equal(readAmount('12,5').cents, 1250);
  assert.equal(readAmount('€ 12.50').cents, 1250);
  assert.equal(readAmount('0.01').cents, 1);
  for (const wrong of ['0', '0,00', '-3', 'abc', '', '1.234', '12 50']) assert.ok(readAmount(wrong).error, wrong);
});

test('6, 9: the fewest payments, and none when it is even', () => {
  assert.deepEqual(due([paid('Nina', 6000), paid('Theo', 3000)]), ['Mia pays Nina 3000']);
  assert.deepEqual(due([paid('Nina', 9000)]), ['Theo pays Nina 3000', 'Mia pays Nina 3000']);
  assert.deepEqual(due(ALL.map(name => paid(name, 3000))), []);
});

test('7: only those who share it owe for it', () => {
  assert.deepEqual(due([paid('Nina', 2000, ['Theo', 'Mia'])]), ['Theo pays Nina 1000', 'Mia pays Nina 1000']);
});

test('8: whoever paid takes the extra cents, even if it was not for them', () => {
  assert.deepEqual(balances([paid('Nina', 1000)]), { Nina: 666, Theo: -333, Mia: -333 });
  assert.deepEqual(balances([paid('Nina', 5, ['Theo', 'Mia'])]), { Nina: 4, Theo: -2, Mia: -2 });
});

test('10, 11: a payment clears the debt once, and correcting it to less leaves the rest', () => {
  const store = openStore(memory());
  store.add(paid('Nina', 6000));
  store.add(paid('Theo', 3000));
  const [debt] = paymentsDue(store.read());
  store.pay(debt, '2026-12-31');
  assert.deepEqual(due(store.read()), []);
  assert.throws(() => store.pay(debt, '2026-12-31'));
  store.correct(store.read()[2], { cents: 2000 });
  assert.deepEqual(due(store.read()), ['Mia pays Nina 1000']);
});

test('12: newest date first and, on the same day, last written first', () => {
  const list = [paid('Nina', 1, ALL, '2026-12-29', 'a'), paid('Nina', 1, ALL, '2026-12-30', 'b'),
    paid('Nina', 1, ALL, '2026-12-28', 'c'), paid('Nina', 1, ALL, '2026-12-30', 'd')];
  assert.equal(newestFirst(list).map(entry => entry.what).join(''), 'dbac');
});

test('13: correcting an entry changes who pays whom', () => {
  const store = openStore(memory());
  store.add(paid('Nina', 6000));
  store.add(paid('Theo', 3000));
  store.correct(store.read()[0], { cents: 9000 });
  assert.deepEqual(due(store.read()), ['Mia pays Nina 4000', 'Theo pays Nina 1000']);
});

test('14: what was deleted comes back in the same place', () => {
  const store = openStore(memory());
  ['a', 'b', 'c'].forEach(what => store.add(paid('Nina', 100, ALL, '2026-12-30', what)));
  store.remove(store.read()[1].id);
  assert.equal(store.read().length, 2);
  store.undo();
  assert.equal(store.read().map(entry => entry.what).join(''), 'abc');
});

test('15: the list is there when the page opens again', () => {
  const storage = memory();
  openStore(storage).add(paid('Nina', 6000));
  assert.equal(openStore(storage).read()[0].cents, 6000);
});

test('16: a copy brings the list back, can be undone, and another file changes nothing', () => {
  const store = openStore(memory());
  store.add(paid('Nina', 6000));
  const copy = store.text();
  store.remove(store.read()[0].id);
  store.bringBack(copy);
  assert.equal(store.text(), copy);
  store.undo();
  assert.deepEqual(store.read(), []);
  for (const other of ['', 'hello', '{}', '{"flatExpenses":1,"entries":[{"id":"x"}]}']) assert.throws(() => store.bringBack(other));
  assert.deepEqual(store.read(), []);
});

test('never: a list that cannot be read is not replaced by an empty one', () => {
  const storage = memory();
  storage.setItem(KEY, 'broken');
  const store = openStore(storage);
  assert.throws(() => store.read());
  assert.throws(() => store.add(paid('Nina', 100)));
  assert.equal(storage.getItem(KEY), 'broken');
});

test('never: something that could not be kept is not said to be added', () => {
  const storage = { ...memory(), setItem() { throw new Error('full'); } };
  assert.throws(() => openStore(storage).add(paid('Nina', 100)), /nothing was changed/);
});

test('never: one window erases what another wrote', () => {
  const storage = memory();
  const [one, other] = [openStore(storage), openStore(storage)];
  one.read();
  other.add(paid('Theo', 100));
  one.add(paid('Nina', 100));
  assert.deepEqual(one.read().map(entry => entry.payer), ['Theo', 'Nina']);
  assert.throws(() => other.undo());
  assert.equal(one.read().length, 2);
  const seen = one.read()[0];
  other.correct(seen, { cents: 200 });
  assert.throws(() => one.correct(seen, { what: 'Bread' }));
  assert.equal(one.read()[0].cents, 200);
});
