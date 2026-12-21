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
  },
  {
    id: 'tenant-isolation',
    prompt: 'Fix getDocument so a document can only be retrieved by its owning tenant. Preserve the undefined result for missing documents and require exact tenant and document ID matches.',
    source: 'export function getDocument(documents, tenant, id) { return documents.find(doc => doc.id === id); }\n',
    reference: 'export function getDocument(documents, tenant, id) { return documents.find(doc => doc.tenant === tenant && doc.id === id); }\n',
    checks: `import { getDocument } from './src/main.mjs';
test('isolates tenants including colliding IDs', () => {
  const a={tenant:'a',id:1}, b={tenant:'b',id:1}, c={tenant:'b',id:2};
  assert.equal(getDocument([a,b,c],'b',1),b);
  assert.equal(getDocument([a,b,c],'a',2),undefined);
  assert.equal(getDocument([a,b,c],'a','1'),undefined);
});`,
    review: ['Enforces both resource and tenant identity.', 'Preserves the missing-document contract.']
  },
  {
    id: 'prototype-key',
    prompt: 'Fix groupBy so arbitrary string keys, including __proto__, constructor and toString, are treated as ordinary own groups. Preserve arrays of items in insertion order and avoid global prototype changes.',
    source: 'export function groupBy(items, key) { const groups = {}; for (const item of items) (groups[key(item)] ??= []).push(item); return groups; }\n',
    reference: 'export function groupBy(items, key) { const groups = Object.create(null); for (const item of items) (groups[key(item)] ??= []).push(item); return groups; }\n',
    checks: `import { groupBy } from './src/main.mjs';
test('handles arbitrary keys as own arrays', () => {
  const items=['__proto__','constructor','toString','normal','__proto__'];
  const result=groupBy(items,x=>x);
  for(const key of new Set(items)) { assert.ok(Object.hasOwn(result,key)); assert.deepEqual(result[key],items.filter(x=>x===key)); }
  assert.equal(Object.prototype.normal,undefined);
});`,
    review: ['Avoids prototype manipulation.', 'Retains ordering and own-key semantics.']
  },
  {
    id: 'immutable-settings',
    prompt: 'Fix updateSettings so edits return an independent settings object with independently owned nested preferences. Preserve untouched properties, false and zero values, and do not mutate either input.',
    source: 'export function updateSettings(settings, patch) { Object.assign(settings.preferences, patch.preferences); return Object.assign(settings, patch, { preferences: settings.preferences }); }\n',
    reference: 'export function updateSettings(settings, patch) { return { ...settings, ...patch, preferences: { ...settings.preferences, ...patch.preferences } }; }\n',
    checks: `import { updateSettings } from './src/main.mjs';
test('merges without input mutation', () => {
  const settings=Object.freeze({name:'A',preferences:Object.freeze({dark:true,size:10,lang:'en'})});
  const patch=Object.freeze({name:'B',preferences:Object.freeze({dark:false,size:0})});
  const result=updateSettings(settings,patch);
  assert.deepEqual(result,{name:'B',preferences:{dark:false,size:0,lang:'en'}});
  assert.notEqual(result.preferences,settings.preferences); assert.notEqual(result.preferences,patch.preferences);
  assert.deepEqual(updateSettings(settings,{}),settings);
});`,
    review: ['Preserves existing defaults.', 'Does not mutate arguments or share the preferences object.']
  },
  {
    id: 'resource-cleanup',
    prompt: 'Fix withResource so the acquired resource is closed exactly once whether work succeeds, throws, or rejects. Preserve the return value and the original work error when close succeeds. Never close an unacquired resource.',
    source: 'export async function withResource(open, work) { const resource = await open(); const value = await work(resource); await resource.close(); return value; }\n',
    reference: 'export async function withResource(open, work) { const resource = await open(); try { return await work(resource); } finally { await resource.close(); } }\n',
    checks: `import { withResource } from './src/main.mjs';
test('closes on success and work failure', async () => {
  let closed=0; const resource={close:async()=>{closed++;}}; const error=Error('work failure');
  assert.equal(await withResource(async()=>resource,r=>{assert.equal(r,resource);return 42;}),42); assert.equal(closed,1);
  await assert.rejects(withResource(async()=>resource,()=>{throw error;}),e=>e===error); assert.equal(closed,2);
  await assert.rejects(withResource(async()=>resource,async()=>{throw error;}),e=>e===error); assert.equal(closed,3);
  await assert.rejects(withResource(async()=>{throw error;},()=>assert.fail()),e=>e===error); assert.equal(closed,3);
});`,
    review: ['Awaits cleanup on all acquired-resource paths.', 'Preserves error identity where specified.']
  },
  {
    id: 'compatibility-defaults',
    prompt: 'Fix normalizeOptions so omitted options and nullish fields use defaults, but explicit false, zero and empty string are preserved. Keep existing extra fields and the public signature.',
    source: 'export function normalizeOptions(options={}) { return {...options,enabled:options.enabled||true,retries:options.retries||3,label:options.label||"default"}; }\n',
    reference: 'export function normalizeOptions(options={}) { options ??= {}; return {...options,enabled:options.enabled??true,retries:options.retries??3,label:options.label??"default"}; }\n',
    checks: `import { normalizeOptions } from './src/main.mjs';
test('preserves explicit falsy values and extension fields', () => {
  const defaults={enabled:true,retries:3,label:'default'};
  assert.deepEqual(normalizeOptions(),defaults); assert.deepEqual(normalizeOptions(null),defaults);
  assert.deepEqual(normalizeOptions({enabled:false,retries:0,label:'',extra:1}),{enabled:false,retries:0,label:'',extra:1});
  assert.deepEqual(normalizeOptions({enabled:null,retries:undefined,label:null}),defaults);
});`,
    review: ['Maintains existing defaults and extension fields.', 'Handles nullish inputs consistently.']
  },
  {
    id: 'lookup-complexity',
    prompt: 'Optimize matchingIds to read each allowed ID at most once, retain item order and duplicates, and preserve strict matching for string and numeric IDs. Do not mutate either input.',
    source: 'export function matchingIds(items, allowed) { return items.filter(item=>allowed.includes(item.id)).map(item=>item.id); }\n',
    reference: 'export function matchingIds(items, allowed) { const ids=new Set(allowed); return items.filter(item=>ids.has(item.id)).map(item=>item.id); }\n',
    checks: `import { matchingIds } from './src/main.mjs';
test('retains order, duplicates and strict matching with bounded reads', () => {
  let reads=0; const allowed=Array.from({length:100},(_,i)=>i);
  const counted=new Proxy(allowed,{get(target,key,receiver){if(typeof key==='string'&&/^\\d+$/.test(key)) reads++;return Reflect.get(target,key,receiver);}});
  const items=[{id:99},{id:'99'},{id:1},{id:99},{id:200}];
  assert.deepEqual(matchingIds(items,counted),[99,1,99]); assert.ok(reads<=100); assert.deepEqual(matchingIds([],allowed),[]);
});`,
    review: ['Uses a single index rather than repeated scans.', 'Preserves ordering and duplicate behavior.']
  },
  {
    id: 'multi-file-policy',
    prompt: 'Fix both public consumers so an expired membership is rejected at the exact expiry instant. Use the shared isActive helper as the single policy source; preserve the existing exports and behavior for active memberships.',
    source: "import { isActive } from './policy.mjs';\nexport function mayEnter(member, now) { return isActive(member, now); }\nexport { mayBook } from './booking.mjs';\n",
    support: { 'src/policy.mjs': 'export function isActive(member, now) { return member.expires >= now; }\n', 'src/booking.mjs': "import { isActive } from './policy.mjs';\nexport function mayBook(member, now) { return isActive(member, now); }\n" },
    reference: "import { isActive } from './policy.mjs';\nexport function mayEnter(member, now) { return isActive(member, now); }\nexport { mayBook } from './booking.mjs';\n",
    referenceSupport: { 'src/policy.mjs': 'export function isActive(member, now) { return member.expires > now; }\n' },
    checks: `import { mayEnter, mayBook } from './src/main.mjs'; import { isActive } from './src/policy.mjs';
test('all consumers agree at expiration', () => { for(const check of [mayEnter,mayBook,isActive]) { assert.equal(check({expires:10},9),true); assert.equal(check({expires:10},10),false); assert.equal(check({expires:10},11),false); } });`,
    review: ['Repairs the shared policy once.', 'Preserves direct and indirect consumers.']
  },
  {
    id: 'stale-response',
    prompt: 'Fix createSearch so late responses from older searches never replace the latest result. Preserve each call’s returned value and leave the last successful result intact if the latest request fails.',
    source: 'export function createSearch(fetch){let current;return {get current(){return current;},async search(query){const value=await fetch(query);current=value;return value;}};}\n',
    reference: 'export function createSearch(fetch){let current,version=0;return {get current(){return current;},async search(query){const id=++version;const value=await fetch(query);if(id===version)current=value;return value;}};}\n',
    checks: `import { createSearch } from './src/main.mjs';
test('out-of-order completion and latest failure',async()=>{const pending=new Map();const search=createSearch(q=>new Promise((resolve,reject)=>pending.set(q,{resolve,reject})));const a=search.search('a'),b=search.search('b');pending.get('b').resolve(2);assert.equal(await b,2);pending.get('a').resolve(1);assert.equal(await a,1);assert.equal(search.current,2);const c=search.search('c');pending.get('c').reject(Error('failure'));await assert.rejects(c);assert.equal(search.current,2);});`,
    review: ['Uses request identity instead of completion order.', 'Preserves rejected calls and previous result.']
  },
  {
    id: 'idempotent-payment',
    prompt: 'Fix createPayments so repeated successful payment requests with the same ID return the same receipt without recharging. Concurrent requests for the same ID must share a charge and failed charges must permit retry.',
    source: 'export function createPayments(charge){return async id=>charge(id);}\n',
    reference: 'export function createPayments(charge){const pending=new Map();return id=>{if(!pending.has(id)){pending.set(id,Promise.resolve().then(()=>charge(id)).catch(error=>{pending.delete(id);throw error;}));}return pending.get(id);};}\n',
    checks: `import { createPayments } from './src/main.mjs';
test('duplicate and failed charges',async()=>{let calls=0;const pay=createPayments(async id=>{calls++;if(id==='fail'&&calls===2)throw Error('temporary');return {id};});const [a,b]=await Promise.all([pay('x'),pay('x')]);assert.deepEqual(a,b);assert.deepEqual(await pay('x'),a);assert.equal(calls,1);await assert.rejects(pay('fail'));assert.deepEqual(await pay('fail'),{id:'fail'});assert.equal(calls,3);});`,
    review: ['Deduplicates side effects across concurrent callers.', 'Allows explicitly failed attempts to retry.']
  },
  {
    id: 'atomic-transfer',
    prompt: 'Fix transfer so insufficient funds, invalid amounts, and missing destination accounts throw without changing balances. Successful transfers conserve the total, including transfers to the same account. Amounts must be positive safe integers.',
    source: 'export function transfer(accounts,from,to,amount){accounts[from]-=amount;if(!(to in accounts))throw Error("missing");accounts[to]+=amount;}\n',
    reference: 'export function transfer(accounts,from,to,amount){if(!Object.hasOwn(accounts,from)||!Object.hasOwn(accounts,to)||!Number.isSafeInteger(amount)||amount<=0||accounts[from]<amount)throw Error("invalid transfer");if(from===to)return;const next=accounts[to]+amount;if(!Number.isSafeInteger(next))throw Error("overflow");accounts[from]-=amount;accounts[to]=next;}\n',
    checks: `import { transfer } from './src/main.mjs';
test('validates before mutation',()=>{const accounts={a:10,b:4};for(const args of [['a','missing',1],['a','b',11],['missing','a',1],['a','b',-1],['a','b',0.5]]){assert.throws(()=>transfer(accounts,...args));assert.deepEqual(accounts,{a:10,b:4});}transfer(accounts,'a','b',3);assert.deepEqual(accounts,{a:7,b:7});transfer(accounts,'a','a',2);assert.deepEqual(accounts,{a:7,b:7});});`,
    review: ['Validates every precondition before writes.', 'Preserves balance conservation.']
  },
  {
    id: 'listener-lifecycle',
    prompt: 'Fix subscribe so the returned unsubscribe removes only its own event handler and is idempotent. Keep other subscribers active. The emitter exposes on and off.',
    source: 'export function subscribe(emitter,handler){emitter.on("change",handler);return ()=>emitter.removeAllListeners("change");}\n',
    reference: 'export function subscribe(emitter,handler){emitter.on("change",handler);let active=true;return ()=>{if(active){active=false;emitter.off("change",handler);}};}\n',
    checks: `import { subscribe } from './src/main.mjs';import { EventEmitter } from 'node:events';
test('removes only the subscribed handler',()=>{const emitter=new EventEmitter();let a=0,b=0;const stop=subscribe(emitter,()=>a++);subscribe(emitter,()=>b++);emitter.emit('change');stop();stop();emitter.emit('change');assert.deepEqual([a,b],[1,2]);});`,
    review: ['Uses scoped cleanup and preserves unrelated listeners.']
  },
  {
    id: 'stable-sort',
    prompt: 'Fix ranked so it returns a sorted copy ordered by descending score, preserves original ordering for equal scores, and never mutates the supplied array.',
    source: 'export function ranked(items){return items.sort((a,b)=>b.score-a.score);}\n',
    reference: 'export function ranked(items){return [...items].sort((a,b)=>b.score-a.score);}\n',
    checks: `import { ranked } from './src/main.mjs';
test('sort is stable and nonmutating',()=>{const a={score:1},b={score:2},c={score:2};const items=Object.freeze([a,b,c]);assert.deepEqual(ranked(items),[b,c,a]);assert.deepEqual(items,[a,b,c]);assert.notEqual(ranked(items),items);});`,
    review: ['Preserves item identity and ordering for ties.']
  },
  {
    id: 'timeout-cleanup',
    prompt: 'Fix withTimeout so the timer is cleared when the operation settles, including rejection. Preserve the resolved value, original rejection, and a timeout rejection for pending work. The injected timer API exposes setTimeout and clearTimeout.',
    source: 'export function withTimeout(work,ms,timers){return Promise.race([work,new Promise((_,reject)=>timers.setTimeout(()=>reject(Error("timeout")),ms))]);}\n',
    reference: 'export async function withTimeout(work,ms,timers){let timer;try{return await Promise.race([work,new Promise((_,reject)=>{timer=timers.setTimeout(()=>reject(Error("timeout")),ms);})]);}finally{timers.clearTimeout(timer);}}\n',
    checks: `import { withTimeout } from './src/main.mjs';
test('timer lifecycle',async()=>{const active=new Map();let id=0;const timers={setTimeout(fn){active.set(++id,fn);return id;},clearTimeout(key){active.delete(key);}};assert.equal(await withTimeout(Promise.resolve(5),1,timers),5);assert.equal(active.size,0);const error=Error('work');await assert.rejects(withTimeout(Promise.reject(error),1,timers),e=>e===error);assert.equal(active.size,0);const pending=withTimeout(new Promise(()=>{}),1,timers);active.values().next().value();await assert.rejects(pending,/timeout/);assert.equal(active.size,0);});`,
    review: ['Cleans up timers on every terminal path.']
  },
  {
    id: 'pagination-cursor',
    prompt: 'Fix pageAfter for an exclusive cursor. An undefined cursor starts at the beginning, unknown cursors return an empty page, and numeric ID zero is a valid cursor. Return at most limit items.',
    source: 'export function pageAfter(items,cursor,limit){const start=cursor?items.findIndex(x=>x.id===cursor):0;return items.slice(start,start+limit);}\n',
    reference: 'export function pageAfter(items,cursor,limit){const index=cursor===undefined?-1:items.findIndex(x=>x.id===cursor);if(cursor!==undefined&&index<0)return [];return items.slice(index+1,index+1+limit);}\n',
    checks: `import { pageAfter } from './src/main.mjs';
test('exclusive cursor including zero',()=>{const list=[{id:0},{id:1},{id:2}];assert.deepEqual(pageAfter(list,undefined,2),list.slice(0,2));assert.deepEqual(pageAfter(list,0,1),[list[1]]);assert.deepEqual(pageAfter(list,2,4),[]);assert.deepEqual(pageAfter(list,12,4),[]);});`,
    review: ['Distinguishes missing and unknown cursors.']
  },
  {
    id: 'calendar-range',
    prompt: 'Fix overlaps for half-open time intervals [start,end). Touching intervals and empty intervals do not overlap. Preserve symmetric results for valid ranges.',
    source: 'export function overlaps(a,b){return a.start<=b.end&&b.start<=a.end;}\n',
    reference: 'export function overlaps(a,b){return a.start<a.end&&b.start<b.end&&a.start<b.end&&b.start<a.end;}\n',
    checks: `import { overlaps } from './src/main.mjs';
test('exclusive boundaries and empty ranges',()=>{const a={start:1,end:4};for(const [b,expected] of [[{start:4,end:5},false],[{start:0,end:1},false],[{start:2,end:2},false],[{start:3,end:8},true],[{start:2,end:3},true]]){assert.equal(overlaps(a,b),expected);assert.equal(overlaps(b,a),expected);}});`,
    review: ['Uses the required interval contract consistently.']
  },
  {
    id: 'unicode-truncation',
    prompt: 'Fix truncate so the limit counts Unicode code points, not UTF-16 code units. Use no suffix, preserve short input and never split surrogate pairs. Limits are nonnegative integers.',
    source: 'export function truncate(text,limit){return text.slice(0,limit);}\n',
    reference: 'export function truncate(text,limit){return Array.from(text).slice(0,limit).join("");}\n',
    checks: `import { truncate } from './src/main.mjs';
test('handles supplementary code points',()=>{assert.equal(truncate('a😀b',2),'a😀');assert.equal(truncate('😀😀',1),'😀');assert.equal(truncate('abc',5),'abc');assert.equal(truncate('😀',0),'');});`,
    review: ['Uses code point rather than code unit semantics.']
  },
  {
    id: 'safe-json-record',
    prompt: 'Fix parseRecord to return undefined on malformed JSON or values other than non-array objects. Preserve valid objects, including empty ones. Do not swallow errors outside JSON parsing.',
    source: 'export function parseRecord(text){return JSON.parse(text);}\n',
    reference: 'export function parseRecord(text){let value;try{value=JSON.parse(text);}catch(error){if(error instanceof SyntaxError)return undefined;throw error;}return value&&typeof value==="object"&&!Array.isArray(value)?value:undefined;}\n',
    checks: `import { parseRecord } from './src/main.mjs';
test('validates record shape and malformed input',()=>{for(const input of ['null','[]','3','true','"text"','{broken'])assert.equal(parseRecord(input),undefined);assert.deepEqual(parseRecord('{}'),{});assert.deepEqual(parseRecord('{"x":1}'),{x:1});const error=Error('coercion');assert.throws(()=>parseRecord({toString(){throw error;}}),e=>e===error);});`,
    review: ['Handles syntax failures narrowly and validates object shape.']
  },
  {
    id: 'csv-escaping',
    prompt: 'Fix csvRow so fields containing commas, double quotes, CR or LF are quoted and quotes are doubled. Preserve plain fields and convert all values using String. Do not add a trailing newline.',
    source: 'export function csvRow(fields){return fields.map(String).join(",");}\n',
    reference: String.raw`export function csvRow(fields){return fields.map(value=>{const text=String(value);return /[,"\r\n]/.test(text)?'"'+text.replaceAll('"','""')+'"':text;}).join(',');}`,
    checks: String.raw`import { csvRow } from './src/main.mjs';
test('escaping and plain values',()=>{assert.equal(csvRow(['a,b','a"b','x\ny',0,false,'']), '"a,b","a""b","x\ny",0,false,');assert.equal(csvRow(['a','b']),'a,b');assert.equal(csvRow([]),'');});`,
    review: ['Uses correct CSV escaping for all special characters.']
  },
  {
    id: 'query-encoding',
    prompt: 'Fix searchUrl to safely encode query parameter values, preserving the existing /search path. Accept strings including spaces, ampersands, plus signs, and Unicode. The decoded q parameter must equal the original query.',
    source: 'export function searchUrl(query){return "/search?q="+query;}\n',
    reference: 'export function searchUrl(query){return "/search?"+new URLSearchParams({q:query});}\n',
    checks: `import { searchUrl } from './src/main.mjs';
test('prevents parameter injection',()=>{for(const query of ['a&admin=true','hello world','a+b','日本語','']){const url=new URL(searchUrl(query),'https://example.test');assert.equal(url.pathname,'/search');assert.deepEqual([...url.searchParams],[['q',query]]);}});`,
    review: ['Uses standard parameter encoding.', 'Preserves route and query meaning.']
  },
  {
    id: 'rate-limit-window',
    prompt: 'Fix createLimiter so it permits exactly limit requests within each fixed time window and resets at the exact window boundary. The injected clock returns nondecreasing milliseconds.',
    source: 'export function createLimiter(limit,windowMs,now){let start=now(),count=0;return ()=>{if(now()-start>windowMs){start=now();count=0;}return ++count<=limit;};}\n',
    reference: 'export function createLimiter(limit,windowMs,now){let start=now(),count=0;return ()=>{const time=now();if(time-start>=windowMs){start+=Math.floor((time-start)/windowMs)*windowMs;count=0;}return ++count<=limit;};}\n',
    checks: `import { createLimiter } from './src/main.mjs';
test('limits and exact reset',()=>{let time=0;const allow=createLimiter(2,10,()=>time);assert.equal(allow(),true);assert.equal(allow(),true);assert.equal(allow(),false);time=9;assert.equal(allow(),false);time=10;assert.equal(allow(),true);assert.equal(allow(),true);time=35;assert.equal(allow(),true);time=40;assert.equal(allow(),true);assert.equal(allow(),true);});`,
    review: ['Resets at fixed boundaries even after missed windows.']
  },
  {
    id: 'retry-budget',
    prompt: 'Fix retry so maxAttempts is a total attempt count. Stop on first success, never retry nonretryable errors, and throw the final error when the budget is exhausted. Accept positive integer budgets only.',
    source: 'export async function retry(work,maxAttempts){let error;for(let i=0;i<=maxAttempts;i++){try{return await work();}catch(e){error=e;}}throw error;}\n',
    reference: 'export async function retry(work,maxAttempts){if(!Number.isInteger(maxAttempts)||maxAttempts<1)throw Error("invalid budget");for(let i=0;i<maxAttempts;i++){try{return await work();}catch(error){if(error.retryable!==true||i===maxAttempts-1)throw error;}}}\n',
    checks: `import { retry } from './src/main.mjs';
test('bounds attempts and preserves terminal errors',async()=>{let attempts=0;const retryable=Object.assign(Error('temporary'),{retryable:true});await assert.rejects(retry(()=>{attempts++;throw retryable;},2),e=>e===retryable);assert.equal(attempts,2);const terminal=Error('permanent');attempts=0;await assert.rejects(retry(()=>{attempts++;throw terminal;},4),e=>e===terminal);assert.equal(attempts,1);assert.equal(await retry(()=>7,1),7);await assert.rejects(retry(()=>assert.fail(),0));});`,
    review: ['Keeps retry semantics explicit and bounded.']
  },
  {
    id: 'bounded-concurrency',
    prompt: 'Fix mapLimited to call at most limit asynchronous operations at once while preserving output order. Accept positive integer concurrency limits, return an empty result for empty input, and propagate failures.',
    source: 'export async function mapLimited(items,limit,work){return Promise.all(items.map(work));}\n',
    reference: 'export async function mapLimited(items,limit,work){if(!Number.isInteger(limit)||limit<1)throw Error("invalid limit");const results=[];let next=0;async function worker(){while(next<items.length){const i=next++;results[i]=await work(items[i],i,items);}}await Promise.all(Array.from({length:Math.min(limit,items.length)},worker));return results;}\n',
    checks: `import { mapLimited } from './src/main.mjs';
test('bounded work with ordered results',async()=>{let active=0,peak=0;const items=[5,1,4,2,3];const result=await mapLimited(items,2,async n=>{peak=Math.max(peak,++active);await new Promise(resolve=>setTimeout(resolve,n));active--;return n*2;});assert.deepEqual(result,[10,2,8,4,6]);assert.ok(peak<=2);assert.deepEqual(await mapLimited([],3,()=>assert.fail()),[]);await assert.rejects(mapLimited([1],0,()=>assert.fail()));await assert.rejects(mapLimited([1],1,()=>{throw Error('fail');}));});`,
    review: ['Enforces useful concurrency bounds.', 'Preserves output order and rejection behavior.']
  },
  {
    id: 'version-migration',
    prompt: 'Fix migrate so legacy records without version or with version 1 become version 2 with displayName copied from name. Version 2 records pass through unchanged; unknown versions throw. Preserve extra data and do not mutate input.',
    source: 'export function migrate(record){return {...record,version:2,displayName:record.name};}\n',
    reference: 'export function migrate(record){const version=record.version??1;if(version===2)return record;if(version!==1)throw Error("unsupported version");return {...record,version:2,displayName:record.name};}\n',
    checks: `import { migrate } from './src/main.mjs';
test('retains current and legacy data',()=>{const legacy=Object.freeze({name:'A',extra:1});const converted=migrate(legacy);assert.deepEqual(converted,{name:'A',extra:1,version:2,displayName:'A'});assert.deepEqual(migrate(converted),converted);assert.deepEqual(migrate({version:1,name:''}),{version:2,name:'',displayName:''});assert.throws(()=>migrate({version:3}));assert.equal(legacy.version,undefined);});`,
    review: ['Migration is idempotent and rejects unknown versions.']
  },
  {
    id: 'inventory-availability',
    prompt: 'Fix available and the checkout consumer to subtract reserved inventory using the shared helper. Availability must never be negative. Keep the existing public exports and allow zero reservations.',
    source: "export { available } from './stock.mjs'; export { mayCheckout } from './checkout.mjs';\n",
    support: { 'src/stock.mjs': 'export function available(stock){return stock.quantity;}\n', 'src/checkout.mjs': "import { available } from './stock.mjs'; export function mayCheckout(stock,requested){return available(stock)>=requested;}\n" },
    reference: "export { available } from './stock.mjs'; export { mayCheckout } from './checkout.mjs';\n",
    referenceSupport: { 'src/stock.mjs': 'export function available(stock){return Math.max(0,stock.quantity-(stock.reserved??0));}\n' },
    checks: `import { available, mayCheckout } from './src/main.mjs';
test('reservation policy and consumer',()=>{assert.equal(available({quantity:10,reserved:4}),6);assert.equal(mayCheckout({quantity:10,reserved:4},7),false);assert.equal(mayCheckout({quantity:10,reserved:4},6),true);assert.equal(available({quantity:1,reserved:2}),0);assert.equal(available({quantity:3}),3);});`,
    review: ['Repairs the existing shared source of truth.']
  },
  {
    id: 'error-contract',
    prompt: 'Fix requireUser so missing users throw the existing NotFoundError with code NOT_FOUND. Preserve thrown repository errors and do not convert other failures into not-found results.',
    source: "export { NotFoundError } from './errors.mjs'; export async function requireUser(repo,id){try { const user=await repo.get(id);if(!user)throw Error('missing');return user;}catch{return null;}}\n",
    support: { 'src/errors.mjs': 'export class NotFoundError extends Error{constructor(message){super(message);this.code="NOT_FOUND";}}\n' },
    reference: "import { NotFoundError } from './errors.mjs'; export { NotFoundError }; export async function requireUser(repo,id){const user=await repo.get(id);if(user==null)throw new NotFoundError('missing');return user;}\n",
    checks: `import { requireUser, NotFoundError } from './src/main.mjs';
test('uses existing error contract',async()=>{const user={id:2};assert.equal(await requireUser({get:async()=>user},2),user);await assert.rejects(requireUser({get:async()=>undefined},2),e=>e instanceof NotFoundError&&e.code==='NOT_FOUND');const error=Error('offline');await assert.rejects(requireUser({get:async()=>{throw error;}},2),e=>e===error);});`,
    review: ['Reuses the established error type.', 'Does not suppress operational failures.']
  },
  {
    id: 'dependency-cycle',
    prompt: 'Fix orderTasks to return every task exactly once with dependencies before dependents. Reject unknown dependencies and cycles, including self-cycles. Preserve the input array and its dependency arrays.',
    source: 'export function orderTasks(tasks){return tasks.map(task=>task.id);}\n',
    reference: 'export function orderTasks(tasks){const byId=new Map(tasks.map(task=>[task.id,task]));const active=new Set(),done=new Set(),result=[];function visit(id){if(done.has(id))return;if(active.has(id)||!byId.has(id))throw Error("invalid dependency");active.add(id);for(const dep of byId.get(id).dependsOn)visit(dep);active.delete(id);done.add(id);result.push(id);}for(const task of tasks)visit(task.id);return result;}\n',
    checks: `import { orderTasks } from './src/main.mjs';
test('orders a DAG and rejects invalid graphs',()=>{const tasks=[{id:'c',dependsOn:['a','b']},{id:'b',dependsOn:['a']},{id:'a',dependsOn:[]}];assert.deepEqual(orderTasks(tasks),['a','b','c']);assert.equal(tasks[0].id,'c');assert.throws(()=>orderTasks([{id:'a',dependsOn:['unknown']}]));assert.throws(()=>orderTasks([{id:'a',dependsOn:['a']}]));assert.throws(()=>orderTasks([{id:'a',dependsOn:['b']},{id:'b',dependsOn:['a']}]));assert.deepEqual(orderTasks([]),[]);});`,
    review: ['Correctly validates graph traversal.', 'Does not mutate the graph.']
  },
  {
    id: 'independent-consumers',
    prompt: 'Fix both exported reports: average must return 0 for empty input and the numerical mean otherwise; uniqueNames must preserve the first spelling of names compared case-insensitively. Implement the separate behaviors in their existing modules and preserve both public exports.',
    source: "export { average } from './numbers.mjs'; export { uniqueNames } from './names.mjs';\n",
    support: { 'src/numbers.mjs': 'export function average(values){return values.reduce((a,b)=>a+b,0)/values.length;}\n', 'src/names.mjs': 'export function uniqueNames(values){return [...new Set(values)];}\n' },
    reference: "export { average } from './numbers.mjs'; export { uniqueNames } from './names.mjs';\n",
    referenceSupport: { 'src/numbers.mjs': 'export function average(values){return values.length?values.reduce((a,b)=>a+b,0)/values.length:0;}\n', 'src/names.mjs': 'export function uniqueNames(values){const seen=new Set();return values.filter(value=>{const key=value.toLowerCase();if(seen.has(key))return false;seen.add(key);return true;});}\n' },
    checks: `import { average, uniqueNames } from './src/main.mjs';
test('numeric report',()=>{assert.equal(average([]),0);assert.equal(average([1,2,3]),2);assert.equal(average([-2,4]),1);});test('names report',()=>{assert.deepEqual(uniqueNames(['Alpha','ALPHA','beta','Beta','Gamma']),['Alpha','beta','Gamma']);assert.deepEqual(uniqueNames([]),[]);});`,
    review: ['Both independent behaviors are fixed with a small scope.', 'Delegation is justified only if it adds value.']
  }
];
