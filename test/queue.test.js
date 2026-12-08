// Unit tests for multiView-queue.js, the queue logic the player loads first.
// Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Q = require('../multiView-queue.js');

const SRC = path.join(__dirname, '..', 'multiView-queue.js');
const F = filter => ({ type: 'filter', filter });
const IMG = id => ({ type: 'image', id: String(id), filter: { performerId: '0' } });
const A = F({ tagId: '5' }), B = F({ performerId: '12' });

// A wall: its tiles in order, each a key, or [key, filter item] for a tile
// that follows a source.
function wall(...tiles) {
    const queue = [], backing = new Map();
    for (const t of tiles) {
        if (Array.isArray(t)) { queue.push(t[0]); backing.set(t[0], t[1]); }
        else queue.push(t);
    }
    return { queue, backing, ref: id => Q.slotRef(queue, backing, id) };
}

// What is left of `items` after the one at `at` goes.
const without = (items, at) => items.filter((_, i) => i !== at);

// A fake Stash for configIO: config holds `queue`; `readReply()`, when
// given, answers the reads instead ('network' for a fetch that fails).
function fakeStash(queue, { readReply, writeReply } = {}) {
    let stored = JSON.stringify(queue);
    const calls = [];
    const answer = (status, body) => ({
        ok: status >= 200 && status < 300,
        json: async () => typeof body === 'string' ? JSON.parse(body) : body,
    });
    const request = async (url, init) => {
        assert.equal(url, '/graphql');
        const body = JSON.parse(init.body);
        calls.push(body);
        if (body.query.includes('configurePlugin')) {
            if (writeReply) { const r = writeReply(); return answer(r.status, r.body); }
            stored = body.variables.input.queue;
            return answer(200, { data: { configurePlugin: {} } });
        }
        const r = readReply ? readReply() : { status: 200, body: { data: { configuration: { plugins: { multiView: { queue: stored } } } } } };
        if (r === 'network') throw new TypeError('Failed to fetch');
        return answer(r.status, r.body);
    };
    return {
        request,
        stored: () => JSON.parse(stored),
        writes: () => calls.filter(c => c.query.includes('configurePlugin')).length,
    };
}

// A store over a fake Stash, with an in-memory cache holding `cached`.
function storeOver(stash, cached) {
    const cache = { text: cached === undefined ? null : JSON.stringify(cached), get() { return this.text; }, set(t) { this.text = t; } };
    const store = Q.createStore({ ...Q.configIO(stash.request), cache });
    return { store, cache };
}

test('loads as one global in a page, and with require in Node', () => {
    const page = vm.createContext({});
    vm.runInContext(fs.readFileSync(SRC, 'utf8'), page);
    assert.deepEqual(Object.keys(page), ['multiViewQueue']);
    assert.equal(page.multiViewQueue.MAX_TILES, 16);
    assert.deepEqual(Object.keys(page.multiViewQueue).sort(), Object.keys(Q).sort());
    assert.ok(Object.isFrozen(Q));
});

test('tile keys', () => {
    assert.equal(Q.sceneOf('5'), '5');
    assert.equal(Q.sceneOf('5~3'), '5');
    assert.equal(Q.sceneOf(5), '5');
    assert.equal(Q.sceneOf('image:7'), 'image:7');
    assert.equal(Q.copyKey('5', 1), '5');
    assert.equal(Q.copyKey('5', 2), '5~2');
    assert.equal(Q.copyKey(5, 1), '5');
    assert.equal(Q.fixedKeyOf('5'), '5');
    assert.equal(Q.fixedKeyOf(IMG(7)), 'image:7');
    assert.equal(Q.fixedKeyOf({ type: 'image', id: 7, filter: {} }), 'image:7');
    assert.equal(Q.fixedKeyOf(A), null);
    assert.equal(Q.fixedKeyOf({ type: 'image', filter: {} }), null);   // no id: not an image
    assert.ok(Q.isImageKey('image:7') && !Q.isImageKey('7') && !Q.isImageKey(7));
    assert.equal(Q.imageIdOf(Q.imageKey('7')), '7');
    assert.ok(Q.isNoneKey(Q.NONE_KEY_PREFIX + 3) && !Q.isNoneKey('3'));
});

test('a stored queue is a list: nothing else reads as one, and nulls are skipped', () => {
    assert.deepEqual(Q.parseQueue(undefined), []);
    assert.deepEqual(Q.parseQueue(''), []);
    assert.deepEqual(Q.parseQueue('not json'), []);
    assert.deepEqual(Q.parseQueue('{"a":1}'), []);
    assert.deepEqual(Q.parseQueue('5'), []);
    assert.deepEqual(Q.parseQueue(JSON.stringify(['1', null, A, IMG(3)])), ['1', A, IMG(3)]);
});

test('slots are the same when their filters are', () => {
    assert.ok(Q.sameFilter(A, F({ tagId: '5' })));
    assert.ok(Q.sameFilter({ type: 'filter', filter: { tagId: '5' }, roll: 1 }, A));   // 3.16's roll means nothing
    assert.ok(!Q.sameFilter(A, B));
    assert.ok(!Q.sameFilter(A, undefined) && !Q.sameFilter(null, A));
    assert.ok(Q.sameFilter({ type: 'filter' }, F({})));
});

// Regression: 2feca90 (removing a filter tile removed another slot, or none,
// so it came back on the next poll), and the copies of a scene since 3.17.
test('removing a tile removes exactly its own slot', async t => {
    await t.test('among several alike filter slots, in wall order', () => {
        const stored = [A, '9', A, B, A];
        const w = wall(['31', A], '9', ['32', A], ['41', B], ['33', A]);
        for (const [id, at] of [['31', 0], ['32', 2], ['33', 4], ['41', 3], ['9', 1]]) {
            const items = stored.slice();
            assert.deepEqual(Q.removeSlot(items, w.ref(id)), { at, entry: stored[at] }, id);
            assert.deepEqual(items, without(stored, at), id);
        }
    });

    await t.test('among copies of one scene', () => {
        const stored = ['5', A, '5', '7', '5'];
        const w = wall('5', ['x', A], '5~2', '7', '5~3');
        for (const [id, at] of [['5', 0], ['5~2', 2], ['5~3', 4], ['7', 3], ['x', 1]]) {
            const items = stored.slice();
            assert.equal(Q.removeSlot(items, w.ref(id)).at, at, id);
            assert.deepEqual(items, without(stored, at), id);
        }
    });

    await t.test('copies ranked by the tiles that stay, not the moving ones', () => {
        // The first tile shows scene 5 as it follows A: the stored '5' is the
        // second tile's.
        const w = wall(['5', A], '5~2');
        assert.deepEqual(w.ref('5~2'), { id: '5~2', filterItem: undefined, rank: 0 });
        assert.equal(Q.slotIndexFor([A, '5'], w.ref('5~2')), 1);
        assert.equal(Q.slotIndexFor([A, '5'], w.ref('5')), 0);
    });

    await t.test('when another client changed the stored queue since', () => {
        const w = wall(['31', A], ['32', A], '7');
        const config = ['8', A, '8', A, '7'];   // two '8's added at the front and between
        const items = config.slice();
        assert.equal(Q.removeSlot(items, w.ref('32')).at, 3);
        assert.deepEqual(items, ['8', A, '8', '7']);
    });

    await t.test('an image clip is no filter slot, though its filter is', () => {
        const zero = F({ performerId: '0' });
        const stored = [IMG(3), zero];
        const w = wall('image:3', ['x', zero]);
        const items = stored.slice();
        assert.equal(Q.removeSlot(items, w.ref('x')).at, 1);
        assert.deepEqual(items, [IMG(3)]);
        const again = stored.slice();
        assert.equal(Q.removeSlot(again, w.ref('image:3')).at, 0);
        assert.deepEqual(again, [zero]);
    });

    await t.test('a dark tile removes its own slot', () => {
        const w = wall(['31', A], ['none:4', A], '7');
        const items = [A, A, '7'];
        assert.equal(Q.removeSlot(items, w.ref('none:4')).at, 1);
    });

    await t.test('more tiles than stored slots (Add ahead of the cache): the last', () => {
        const w = wall(['31', A], ['32', A], ['33', A]);
        const items = [A, '7', A];
        assert.equal(Q.removeSlot(items, w.ref('33')).at, 2);
    });

    await t.test('a slot already gone elsewhere: nothing removed', () => {
        const w = wall(['31', A], '7');
        for (const id of ['31', '7']) {
            const items = ['8', B];
            assert.equal(Q.removeSlot(items, w.ref(id)), null);
            assert.deepEqual(items, ['8', B]);
        }
    });
});

test('swapping two tiles swaps their slots', () => {
    const stored = [A, '5', B, '5'];
    const w = wall(['31', A], '5', ['41', B], '5~2');
    const items = stored.slice();
    assert.deepEqual(Q.swapSlots(items, w.ref('31'), w.ref('5~2')), [0, 3]);
    assert.deepEqual(items, ['5', '5', B, A]);
    // Not when either is gone, or both are the one slot.
    assert.equal(Q.swapSlots(['5', B], w.ref('31'), w.ref('41')), null);
    const one = wall(['31', A], ['32', A]);
    assert.equal(Q.swapSlots([A], one.ref('31'), one.ref('32')), null);
});

test('rewriting a slot writes over that one only', () => {
    const w = wall(['31', A], ['32', A], '7');
    const items = [A, A, '7'];
    assert.deepEqual(Q.writeSlot(items, w.ref('32'), '32'), { at: 1, was: A });
    assert.deepEqual(items, [A, '32', '7']);
    assert.equal(Q.writeSlot(['7'], w.ref('31'), B), null);
});

test('Replace finds every slot before writing over any', () => {
    // Every following tile follows B now. Written over one at a time, the
    // first new B slot would be taken for the B tile's own slot; and two
    // tiles that land on one slot (the last, as more tiles than slots do)
    // write it once.
    const w = wall(['31', A], ['41', B], ['32', A], ['33', A]);
    const items = [A, B, A];
    const made = [];
    const was = Q.writeSlots(items, ['31', '32', '41', '33'].map(w.ref), () => { const it = F({ ...B.filter }); made.push(it); return it; });
    assert.deepEqual(was, [[0, A], [2, A], [1, B]]);
    assert.deepEqual(items, [B, B, B]);
    assert.equal(made.length, 3);
    assert.notEqual(made[0], made[1]);   // a fresh item each
    const none = ['7'];
    assert.deepEqual(Q.writeSlots(none, [w.ref('31')], () => B), []);
    assert.deepEqual(none, ['7']);
});

test('another tile of a scene: its slot becomes two of the scene, room allowing', () => {
    const w = wall(['31', A], '7');
    const items = [A, '7'];
    assert.deepEqual(Q.copySlot(items, w.ref('31'), '31'), { at: 0, was: A });
    assert.deepEqual(items, ['31', '31', '7']);
    const full = Array.from({ length: Q.MAX_TILES }, (_, i) => String(i + 100));
    full[3] = '7';
    assert.equal(Q.copySlot(full.slice(), w.ref('7'), '7'), null);
    assert.equal(Q.copySlot(['8'], w.ref('7'), '7'), null);
});

test('a new tile goes after its tile, or at the end when that has gone', () => {
    const w = wall('5', ['31', A], '7');
    const items = ['5', A, '7'];
    assert.deepEqual(Q.insertAfterSlot(items, w.ref('31'), B), { at: 2 });
    assert.deepEqual(items, ['5', A, B, '7']);
    const gone = ['5', '7'];
    assert.deepEqual(Q.insertAfterSlot(gone, w.ref('31'), B), { at: 2 });
    assert.deepEqual(gone, ['5', '7', B]);
    const full = Array.from({ length: Q.MAX_TILES }, (_, i) => String(i));
    assert.equal(Q.insertAfterSlot(full, w.ref('5'), B), null);
    assert.equal(full.length, Q.MAX_TILES);
});

test('Add puts new slots at the end, as many as there is room for', () => {
    const items = Array.from({ length: 13 }, (_, i) => String(i));
    let n = 0;
    assert.deepEqual(Q.appendSlots(items, 5, () => F({ n: ++n })), { at: 13, k: 3 });
    assert.equal(items.length, Q.MAX_TILES);
    assert.deepEqual(items.slice(13), [F({ n: 1 }), F({ n: 2 }), F({ n: 3 })]);
    assert.equal(Q.appendSlots(items, 1, () => A), null);
    assert.equal(Q.appendSlots([], 0, () => A), null);
});

test('a wall from scratch numbers a scene\'s copies and leaves the filter slots to fill', () => {
    const { out, slots } = Q.planResolve(['5', A, '5', IMG(3), '5', B, '7']);
    assert.deepEqual(out, ['5', null, '5~2', 'image:3', '5~3', null, '7']);
    assert.deepEqual(slots, [1, 5]);
});

test('re-resolving keeps the tiles on the wall', async t => {
    await t.test('filter tiles keep their scenes, in wall order', () => {
        const w = wall(['11', A], '5', ['12', A], ['21', B]);
        const raw = [A, '5', A, B];
        const { out, slots, backing } = Q.planPreserving(raw, w.queue, w.backing);
        assert.deepEqual(out, ['11', '5', '12', '21']);
        assert.deepEqual(slots, []);
        assert.deepEqual([...backing.keys()], ['11', '12', '21']);
        assert.equal(backing.get('11'), raw[0]);
        assert.equal(backing.get('21'), raw[3]);
    });

    await t.test('a slot added elsewhere is left to fill, one removed takes the last tile', () => {
        const w = wall(['11', A], '5', ['12', A]);
        assert.deepEqual(Q.planPreserving([A, '5', A, A], w.queue, w.backing).slots, [3]);
        const fewer = Q.planPreserving(['5', A], w.queue, w.backing);
        assert.deepEqual(fewer.out, ['5', '11']);
        assert.deepEqual([...fewer.backing.keys()], ['11']);
    });

    await t.test('copies of a scene keep their keys, and a new one gets a free key', () => {
        const w = wall('5', '5~2', '7');
        assert.deepEqual(Q.planPreserving(['5', '7', '5'], w.queue, w.backing).out, ['5', '7', '5~2']);
        assert.deepEqual(Q.planPreserving(['5', '5', '7', '5'], w.queue, w.backing).out, ['5', '5~2', '7', '5~3']);
        const gap = wall('5', '5~3');
        assert.deepEqual(Q.planPreserving(['5', '5', '5'], gap.queue, gap.backing).out, ['5', '5~3', '5~2']);
    });

    await t.test('a scene kept elsewhere turns the moving tile showing it', () => {
        // Keep this scene on another device: the A slot became '5'.
        const w = wall(['5', A], '7');
        const kept = Q.planPreserving(['5', '7'], w.queue, w.backing);
        assert.deepEqual(kept.out, ['5', '7']);
        assert.equal(kept.backing.size, 0);
        // Scene 5 added elsewhere while the A tile shows it: that tile stays
        // on 5, and the A slot finds a new scene.
        const added = Q.planPreserving([A, '7', '5'], w.queue, w.backing);
        assert.deepEqual(added.out, [null, '7', '5']);
        assert.deepEqual(added.slots, [0]);
        assert.equal(added.backing.size, 0);
    });

    await t.test('image clips and dark tiles keep theirs', () => {
        const w = wall('image:3', ['none:1', A]);
        const { out, slots, backing } = Q.planPreserving([IMG(3), A], w.queue, w.backing);
        assert.deepEqual(out, ['image:3', 'none:1']);
        assert.deepEqual(slots, []);
        assert.equal(backing.get('none:1'), A);
    });
});

// Regression: de9f4a2. A failed read was taken for an empty queue: a change
// was written over the whole stored queue, and a poll emptied the wall.
test('a failed or empty read never overwrites the saved queue', async t => {
    const saved = ['1', A, '2'];
    const failures = {
        'GraphQL errors': { status: 200, body: { errors: [{ message: 'boom' }], data: null } },
        'no data': { status: 200, body: {} },
        'data null': { status: 200, body: { data: null } },
        'no configuration': { status: 200, body: { data: { configuration: null } } },
        'no plugins': { status: 200, body: { data: { configuration: { plugins: null } } } },
        'HTTP 500 with a queue in it': { status: 500, body: { data: { configuration: { plugins: { multiView: { queue: '[]' } } } } } },
        'a body that is no JSON': { status: 502, body: '<html>Bad gateway</html>' },
        'no answer': 'network',
    };
    for (const [why, reply] of Object.entries(failures)) {
        await t.test(why, async () => {
            const stash = fakeStash(saved, { readReply: () => reply });
            const { store, cache } = storeOver(stash, saved);
            const before = cache.text;
            await assert.rejects(store.read());
            // A + on a scene, a removal, and a wipe: none is written.
            assert.equal(await store.mutate(items => { items.push('42'); return items; }), 'failed');
            assert.equal(await store.mutate(items => (Q.removeSlot(items, { id: '2', rank: 0 }), items)), 'failed');
            assert.equal(await store.mutate(() => []), 'failed');
            assert.equal(stash.writes(), 0);
            assert.deepEqual(stash.stored(), saved);
            assert.equal(cache.text, before);
            // The poll keeps the cache, so the wall stays.
            assert.equal(await store.seed(), false);
            assert.equal(cache.text, before);
            assert.equal(store.busy(), false);
        });
    }

    await t.test('a config with no queue in it yet is an empty queue', async () => {
        for (const plugins of [{}, { multiView: {} }, { multiView: { queue: '' } }]) {
            const stash = fakeStash([], { readReply: () => ({ status: 200, body: { data: { configuration: { plugins } } } }) });
            const { store } = storeOver(stash, ['9']);
            assert.deepEqual(await store.read(), []);
            assert.equal(await store.mutate(items => { items.push('42'); return items; }), 'written');
            assert.equal(stash.writes(), 1);
        }
    });
});

// Regression: fcecc68. A refused write was cached as if it were saved.
test('a refused write is no write', async () => {
    for (const reply of [{ status: 200, body: { errors: [{ message: 'no' }] } }, { status: 500, body: { data: {} } }, { status: 200, body: 'not json' }]) {
        const stash = fakeStash(['1'], { writeReply: () => reply });
        const { store, cache } = storeOver(stash, ['1']);
        assert.equal(await store.mutate(items => { items.push('2'); return items; }), 'failed');
        assert.deepEqual(JSON.parse(cache.text), ['1']);
        assert.deepEqual(stash.stored(), ['1']);
    }
});

test('a change is made to the queue as stored now, and cached', async () => {
    // The cache is behind: another client added '9' since.
    const stash = fakeStash(['1', A, '9']);
    const { store, cache } = storeOver(stash, ['1', A]);
    const w = wall('1', ['31', A]);
    let removed = null;
    const res = await store.mutate(items => { removed = Q.removeSlot(items, w.ref('31')); return removed && items; });
    assert.equal(res, 'written');
    assert.deepEqual(removed, { at: 1, entry: A });
    assert.deepEqual(stash.stored(), ['1', '9']);
    assert.deepEqual(store.cached(), ['1', '9']);
    assert.equal(cache.text, JSON.stringify(['1', '9']));
});

test('a change with nothing to do writes nothing, and the cache catches up', async () => {
    const stash = fakeStash(['1', '9']);
    const { store } = storeOver(stash, ['1']);
    assert.equal(await store.mutate(() => null), 'skipped');
    assert.equal(stash.writes(), 0);
    assert.deepEqual(store.cached(), ['1', '9']);
});

test('the cache reads as the player has always read it', () => {
    const stash = fakeStash([]);
    const { store, cache } = storeOver(stash);
    assert.deepEqual(store.cached(), []);
    cache.text = JSON.stringify(['1', null, A]);
    assert.deepEqual(store.cached(), ['1', A]);
    cache.text = '{broken';
    assert.deepEqual(store.cached(), []);
    store.saveCached(['2']);
    assert.equal(cache.text, '["2"]');
});

test('a poll seeds the cache only when config changed', async () => {
    const stash = fakeStash(['1', A]);
    const { store, cache } = storeOver(stash);
    assert.equal(await store.seed(), true);
    assert.equal(cache.text, JSON.stringify(['1', A]));
    assert.equal(await store.seed(), false);
});

// Regression: b07846c. A poll whose read was out when a tile was removed
// could land after the write with the queue from before, and put it back.
test('a poll whose read crossed a write drops what it read', async () => {
    const reads = [];
    const writes = [];
    const cache = { text: '["1","2"]', get() { return this.text; }, set(t) { this.text = t; } };
    const store = Q.createStore({
        read: () => new Promise(resolve => reads.push(resolve)),
        write: async q => { writes.push(q); },
        cache,
    });
    const poll = store.seed();                 // its read is out
    const change = store.mutate(items => items.filter(x => x !== '2'));
    assert.equal(store.busy(), true);
    reads[1](['1', '2']);                     // the change's read
    assert.equal(await change, 'written');
    assert.equal(store.busy(), false);
    reads[0](['1', '2']);                     // the poll's, from before the change
    assert.equal(await poll, false);
    assert.equal(cache.text, '["1"]');
    assert.deepEqual(writes, [['1']]);
});

test('a poll skips while a write is out', async () => {
    let release;
    const cache = { text: '[]', get() { return this.text; }, set(t) { this.text = t; } };
    const store = Q.createStore({
        read: async () => ['1'],
        write: () => new Promise(resolve => { release = resolve; }),
        cache,
    });
    const change = store.mutate(items => [...items, '2']);
    await new Promise(r => setImmediate(r));
    assert.equal(store.busy(), true);
    assert.equal(await store.seed(), false);
    assert.equal(cache.text, '[]');
    release();
    assert.equal(await change, 'written');
    assert.equal(cache.text, '["1","2"]');
});
