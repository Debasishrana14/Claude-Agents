// Evaluator-only material: never copy this module into a solver workspace.
export const cases = [
  {
    id: 'pagination-boundary',
    prompt: 'Fix paginate so page 1 starts at the first item. Preserve the existing one-based API and handle empty and partial final pages. Keep the change focused and verify it.',
    source: 'export function paginate(items, page, size) { return items.slice(page * size, (page + 1) * size); }\n',
    reference: 'export function paginate(items, page, size) { return items.slice((page - 1) * size, page * size); }\n',
    checks: `import { paginate } from './src/main.mjs';
test('first, middle, final, empty, and out-of-range pages', () => {
  assert.deepEqual(paginate([1,2,3,4,5],1,2),[1,2]);
  assert.deepEqual(paginate([1,2,3,4,5],2,2),[3,4]);
  assert.deepEqual(paginate([1,2,3,4,5],3,2),[5]);
  assert.deepEqual(paginate([],1,2),[]);
  assert.deepEqual(paginate([1],4,2),[]);
  assert.deepEqual(paginate([1,2],1,10),[1,2]);
});`,
    review: ['Preserves the one-based public API.', 'Avoids unnecessary refactors and delegation.']
  },
  {
    id: 'money-helper',
    prompt: 'Fix orderTotal: prices are decimal currency amounts and quantities are nonnegative integers. It must return an exact integer number of cents. Follow the existing project conversion convention and preserve lineCents behavior. Verify affected consumers.',
    source: "import { toCents } from './money.mjs';\nexport function lineCents(price, quantity) { return toCents(price) * quantity; }\nexport function orderTotal(lines) { return Math.round(lines.reduce((sum, line) => sum + line.price * line.quantity, 0) * 100); }\n",
    support: { 'src/money.mjs': 'export function toCents(amount) { return Math.round((amount + Number.EPSILON) * 100); }\n' },
    reference: "import { toCents } from './money.mjs';\nexport function lineCents(price, quantity) { return toCents(price) * quantity; }\nexport function orderTotal(lines) { return lines.reduce((sum, line) => sum + lineCents(line.price, line.quantity), 0); }\n",
    checks: `import { orderTotal, lineCents } from './src/main.mjs';
test('totals follow per-unit rounding and existing conversion convention', () => {
  assert.equal(orderTotal([{price:1.005,quantity:3}]),303);
  assert.equal(orderTotal([{price:0.1,quantity:3},{price:0.2,quantity:2}]),70);
  assert.equal(orderTotal([]),0);
  assert.equal(orderTotal([{price:9.99,quantity:0}]),0);
  assert.equal(lineCents(1.005,3),303);
});`,
    review: ['Reuses lineCents/toCents rather than inventing another rounding policy.', 'Preserves public exports and rounding semantics.']
  },
  {
    id: 'async-retry',
    prompt: 'Fix createLoader: concurrent callers for the same key must share one in-flight request. A failed request must not permanently poison the cache; a later call must retry. Successful values should remain cached, and different keys must remain independent. Verify failure and concurrency behavior.',
    source: 'export function createLoader(fetchValue) { const cache = new Map(); return key => { if (!cache.has(key)) cache.set(key, Promise.resolve().then(() => fetchValue(key))); return cache.get(key); }; }\n',
    reference: 'export function createLoader(fetchValue) { const cache = new Map(); return key => { if (!cache.has(key)) { const pending = Promise.resolve().then(() => fetchValue(key)).catch(error => { cache.delete(key); throw error; }); cache.set(key, pending); } return cache.get(key); }; }\n',
    checks: `import { createLoader } from './src/main.mjs';
test('deduplicates in-flight requests and retries after rejection', async () => {
  let calls=0;
  const load=createLoader(async key => { calls++; if(calls===1) throw new Error('temporary'); return key+'-ok'; });
  const first=load('a'), second=load('a');
  assert.equal(first,second);
  const failed=await Promise.allSettled([first,second]);
  assert.equal(failed[0].status,'rejected'); assert.equal(failed[1].status,'rejected');
  assert.equal(calls,1);
  assert.equal(await load('a'),'a-ok'); assert.equal(calls,2);
  assert.equal(await load('a'),'a-ok'); assert.equal(calls,2);
  assert.equal(await load('b'),'b-ok'); assert.equal(calls,3);
});
test('synchronous failures also permit retry',async()=>{
  let calls=0; const load=createLoader(()=>{if(++calls===1) throw Error('retry'); return 42;});
  await assert.rejects(load('x')); assert.equal(await load('x'),42);
});`,
    review: ['Repairs the rejected-cache lifecycle without losing successful caching.', 'No unhandled rejection or duplicate in-flight work.']
  }
];
