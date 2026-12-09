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

// A fake Stash: the plugin's config holds `queue` (`config` replaces it
// whole; null: no multiView config at all). runPluginOperation runs the
// real backend (Q.serve) over it, and configurePlugin replaces the whole
// config, as Stash's does. `readReply()`, when given, answers every read of
// the config instead, the backend's own too ('network' for a fetch that
// fails); `writeReply()` every save. `noBackend`: a Stash that doesn't run
// it. `onSleep(n)`: the backend waits, its n-th time (others may change the
// config meanwhile); `clock` its time.
function fakeStash(queue, { config, readReply, writeReply, noBackend, onSleep, clock } = {}) {
    let stored = config !== undefined ? config : { queue: JSON.stringify(queue) };
    const calls = [];
    let sleeps = 0;
    const answer = (status, body) => ({
        ok: status >= 200 && status < 300,
        json: async () => typeof body === 'string' ? JSON.parse(body) : body,
    });
    const okReply = r => r.status >= 200 && r.status < 300 && typeof r.body === 'object' && !r.body.errors?.length;
    // Stash's side of a read and a save, as the backend's gql.Do has them.
    const readData = () => {
        if (!readReply) return { configuration: { plugins: stored === null ? {} : { multiView: stored } } };
        const r = readReply();
        if (r === 'network' || !okReply(r)) throw new Error('read failed');
        return r.body.data;
    };
    const saveData = input => {
        if (writeReply && !okReply(writeReply())) throw new Error('write refused');
        stored = { ...input };
        calls.push({ query: 'configurePlugin (backend)' });
        return { configurePlugin: {} };
    };
    const gqlDo = (q, v) => q.includes('configurePlugin') ? saveData(v.input) : readData();
    const request = async (url, init) => {
        assert.equal(url, '/graphql');
        const body = JSON.parse(init.body);
        calls.push(body);
        if (readReply && readReply() === 'network') throw new TypeError('Failed to fetch');
        if (body.query.includes('runPluginOperation')) {
            if (noBackend) return answer(200, { errors: [{ message: 'empty exec value' }], data: { runPluginOperation: null } });
            const now = clock || Date.now;
            const sleep = () => { sleeps++; if (onSleep) onSleep(sleeps, api); };
            try {
                return answer(200, { data: { runPluginOperation: Q.serve(body.variables.args, gqlDo, 'me', sleep, now) } });
            } catch (e) {
                return answer(200, { errors: [{ message: e.message.startsWith('multiView:') ? e.message : 'multiView: ' + e.message }], data: { runPluginOperation: null } });
            }
        }
        if (body.query.includes('configurePlugin')) {
            if (writeReply) { const r = writeReply(); return answer(r.status, r.body); }
            stored = { ...(stored || {}), ...body.variables.input };
            return answer(200, { data: { configurePlugin: {} } });
        }
        if (readReply) { const r = readReply(); return answer(r.status, r.body); }
        return answer(200, { data: readData() });
    };
    const api = {
        request,
        gqlDo,
        stored: () => JSON.parse(stored?.queue || '[]'),
        config: () => stored,
        set: values => { stored = { ...stored, ...values }; },
        writes: () => calls.filter(c => c.query.includes('configurePlugin')).length,
        ops: () => calls.filter(c => c.query.includes('runPluginOperation')).length,
    };
    return api;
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
    for (const noBackend of [false, true]) {
        for (const [why, reply] of Object.entries(failures)) {
            await t.test(`${why}${noBackend ? ', no backend' : ''}`, async () => {
                const stash = fakeStash(saved, { readReply: () => reply, noBackend });
                const { store, cache } = storeOver(stash, saved);
                const before = cache.text;
                await assert.rejects(store.read());
                // A + on a scene, a removal, and a wipe: none is written.
                assert.equal((await store.change({ op: 'toggleScene', id: '42', want: true })).status, 'failed');
                assert.equal((await store.change({ op: 'removeSlot', ref: { id: '2', rank: 0 } })).status, 'failed');
                assert.equal((await store.change({ op: 'replace', items: [] })).status, 'failed');
                assert.equal(stash.writes(), 0);
                assert.deepEqual(stash.stored(), saved);
                assert.equal(cache.text, before);
                // The poll keeps the cache, so the wall stays.
                assert.equal(await store.seed(), false);
                assert.equal(cache.text, before);
                assert.equal(store.busy(), false);
            });
        }
    }

    await t.test('a config with no queue in it yet is an empty queue', async () => {
        for (const noBackend of [false, true]) {
            for (const config of [null, {}, { queue: '' }]) {
                const stash = fakeStash([], { config, noBackend });
                const { store } = storeOver(stash, ['9']);
                assert.deepEqual(await store.read(), []);
                assert.equal((await store.change({ op: 'toggleScene', id: '42', want: true })).status, 'written');
                assert.deepEqual(stash.stored(), ['42']);
            }
        }
    });
});

// Regression: fcecc68. A refused write was cached as if it were saved.
test('a refused write is no write', async () => {
    for (const noBackend of [false, true]) {
        for (const reply of [{ status: 200, body: { errors: [{ message: 'no' }] } }, { status: 500, body: { data: {} } }, { status: 200, body: 'not json' }]) {
            const stash = fakeStash(['1'], { writeReply: () => reply, noBackend });
            const { store, cache } = storeOver(stash, ['1']);
            assert.equal((await store.change({ op: 'toggleScene', id: '2', want: true })).status, 'failed');
            assert.deepEqual(JSON.parse(cache.text), ['1']);
            assert.deepEqual(stash.stored(), ['1']);
        }
    }
});

test('a change is made to the queue as stored now, and cached', async () => {
    for (const noBackend of [false, true]) {
        // The cache is behind: another client added '9' since.
        const stash = fakeStash(['1', A, '9'], { noBackend });
        const { store, cache } = storeOver(stash, ['1', A]);
        const w = wall('1', ['31', A]);
        const res = await store.change({ op: 'removeSlot', ref: w.ref('31') });
        assert.equal(res.status, 'written');
        assert.deepEqual(res.hit, { at: 1, entry: A });
        assert.deepEqual(res.items, ['1', '9']);
        assert.deepEqual(stash.stored(), ['1', '9']);
        assert.deepEqual(store.cached(), ['1', '9']);
        assert.equal(cache.text, JSON.stringify(['1', '9']));
    }
});

test('a change with nothing to do writes nothing, and the cache catches up', async () => {
    for (const noBackend of [false, true]) {
        const stash = fakeStash(['1', '9'], { noBackend });
        const { store } = storeOver(stash, ['1']);
        assert.equal((await store.change({ op: 'toggleScene', id: '1', want: true })).status, 'skipped');
        assert.equal(stash.writes(), 0);
        assert.deepEqual(store.cached(), ['1', '9']);
    }
});

test('a Stash that does not run the backend is asked once, then changed from here', async () => {
    const stash = fakeStash(['1'], { noBackend: true });
    const { store } = storeOver(stash, ['1']);
    assert.equal((await store.change({ op: 'toggleScene', id: '2', want: true })).status, 'written');
    assert.equal((await store.change({ op: 'toggleScene', id: '3', want: true })).status, 'written');
    assert.equal(stash.ops(), 1);
    assert.deepEqual(stash.stored(), ['1', '2', '3']);
});

test('a failing backend is a failure: nothing is changed from here instead', async () => {
    // The backend's own error (its read failed, say): no write from the page.
    const stash = fakeStash(['1']);
    const { store } = storeOver(stash, ['1']);
    stash.set({ queueLock: `other@${Date.now()}` });
    const io = Q.configIO(async (url, init) => {
        const body = JSON.parse(init.body);
        if (body.query.includes('runPluginOperation')) return { ok: true, json: async () => ({ errors: [{ message: 'multiView: config read failed' }], data: { runPluginOperation: null } }) };
        return stash.request(url, init);
    });
    assert.equal((await Q.sendChange(io, { op: 'toggleScene', id: '2', want: true })).status, 'failed');
    assert.equal(stash.writes(), 0);
    // An HTTP error, the same.
    const io500 = Q.configIO(async () => ({ ok: false, json: async () => ({}) }));
    assert.equal((await Q.sendChange({ ...io500, read: async () => ['1'], write: async () => assert.fail('wrote') }, { op: 'clear' })).status, 'failed');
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
    const change = store.change({ op: 'removeScene', id: '2' });
    assert.equal(store.busy(), true);
    reads[1](['1', '2']);                     // the change's read
    assert.equal((await change).status, 'written');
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
    const change = store.change({ op: 'toggleScene', id: '2', want: true });
    await new Promise(r => setImmediate(r));
    assert.equal(store.busy(), true);
    assert.equal(await store.seed(), false);
    assert.equal(cache.text, '[]');
    release();
    assert.equal((await change).status, 'written');
    assert.equal(cache.text, '["1","2"]');
});

// ── Changes as data, and the backend ───────────────────────────────────

test('each change does what it says, and nothing when it does not apply', () => {
    const run = (items, c) => { const work = items.slice(); return { hit: Q.applyChange(work, c), items: work }; };
    // replace: only over the queue it expects, when it says one.
    assert.deepEqual(run(['1'], { op: 'replace', items: ['2', A] }).items, ['2', A]);
    assert.equal(run(['1'], { op: 'replace', expect: '["9"]', items: [] }).hit, null);
    assert.deepEqual(run(['1', A], { op: 'replace', expect: JSON.stringify(['1', A]), items: ['3'] }).items, ['3']);
    // clear gives what was there; an empty wall is nothing to clear.
    assert.deepEqual(run(['1', A], { op: 'clear' }), { hit: { cleared: ['1', A] }, items: [] });
    assert.equal(run([], { op: 'clear' }).hit, null);
    // toggleScene: on at the end, off takes every tile of it; not when so already, nor past 16.
    assert.deepEqual(run(['1'], { op: 'toggleScene', id: 2, want: true }).items, ['1', '2']);
    assert.equal(run(['1'], { op: 'toggleScene', id: '1', want: true }).hit, null);
    assert.deepEqual(run(['1', '5', A, '5'], { op: 'toggleScene', id: '5', want: false }).items, ['1', A]);
    assert.equal(run(Array.from({ length: 16 }, (_, i) => String(i)), { op: 'toggleScene', id: '99', want: true }).hit, null);
    // toggleImage, the same for a clip.
    assert.deepEqual(run(['1'], { op: 'toggleImage', id: 7, want: true }).items, ['1', IMG(7)]);
    assert.deepEqual(run([IMG(7), '1', IMG(7)], { op: 'toggleImage', id: '7', want: false }).items, ['1']);
    // removeItem: the item the list showed, found by value when it moved.
    assert.deepEqual(run(['1', A, '2'], { op: 'removeItem', index: 1, item: JSON.stringify(A) }).items, ['1', '2']);
    assert.deepEqual(run(['0', '1', A, '2'], { op: 'removeItem', index: 1, item: JSON.stringify(A) }).items, ['0', '1', '2']);
    assert.equal(run(['1'], { op: 'removeItem', index: 0, item: '"9"' }).hit, null);
    // removeScene, replaceScene (a wall tile's Remove and More of).
    assert.deepEqual(run(['5', A, '5'], { op: 'removeScene', id: '5' }), { hit: { at: [0, 2] }, items: [A] });
    assert.deepEqual(run(['1', '5', A, '5'], { op: 'replaceScene', id: '5', entry: B }).items, ['1', B, A]);
    assert.equal(run(['1'], { op: 'replaceScene', id: '5', entry: B }).hit, null);
    // resize: fewer drops the last ones, more adds the entry; the same is nothing.
    assert.deepEqual(run(['1', A, '2'], { op: 'resize', count: 1 }), { hit: { dropped: [A, '2'] }, items: ['1'] });
    assert.deepEqual(run(['1'], { op: 'resize', count: 3, entry: B }).items, ['1', B, B]);
    assert.equal(run(['1'], { op: 'resize', count: 1 }).hit, null);
    // An entry put in several places is several entries.
    const { items } = run([], { op: 'appendSlots', count: 2, entry: A });
    assert.notEqual(items[0], items[1]);
    assert.throws(() => Q.applyChange([], { op: 'nonsense' }), /^Error: multiView: no such change/);
});

test('the Multiview panel adds and replaces as it always has', () => {
    const run = (items, how, plan) => { const work = items.slice(); return { hit: Q.applyChange(work, { op: 'send', how, plan }), items: work }; };
    const P = F({ tagId: '9' });
    // Replace: the tiles that follow something change, the others stay.
    let r = run(['1', A, B], 'replace', { item: P });
    assert.deepEqual(r.items, ['1', P, P]);
    assert.deepEqual(r.hit, { replaced: 2, before: ['1', A, B] });
    assert.deepEqual(run(['1', IMG(3)], 'replace', { item: P }).hit, { skip: true, why: 'nothingFollows' });
    // Add: as many as there is room for.
    r = run(Array.from({ length: 14 }, (_, i) => String(i)), 'add', { item: P, count: 4 });
    assert.equal(r.items.length, 16);
    assert.equal(r.hit.added, 2);
    assert.deepEqual(run(Array.from({ length: 16 }, (_, i) => String(i)), 'add', { item: P, count: 1 }).hit, { skip: true, why: 'wallFull' });
    // Ticked scenes: those not on yet, in the places of the following tiles, the rest after.
    r = run(['1', A, '2', B], 'replace', { ticked: ['1', '7', '8', '9'] });
    assert.deepEqual(r.items, ['1', '7', '2', '8', '9']);
    assert.deepEqual({ ...r.hit, before: undefined }, { replaced: 2, added: 3, on: 1, cut: 0, before: undefined });
    assert.deepEqual(run(['1', A], 'add', { ticked: [1] }).hit, { skip: true, why: 'allOn' });
    r = run(['1', A], 'add', { ticked: ['7', '8'] });
    assert.deepEqual(r.items, ['1', A, '7', '8']);
});

test('the backend: one request reads, changes and saves, and lets its lock go', () => {
    const stash = fakeStash(['1', A]);
    stash.set({ other: 'kept' });
    const out = Q.serve({ change: JSON.stringify({ op: 'toggleScene', id: '2', want: true }) }, stash.gqlDo, 'me');
    assert.equal(out.status, 'written');
    assert.deepEqual(JSON.parse(out.queue), ['1', A, '2']);
    assert.deepEqual(stash.stored(), ['1', A, '2']);
    // configurePlugin replaces the whole config: the rest of it is kept.
    assert.equal(stash.config().other, 'kept');
    assert.equal(stash.config().queueLock, '');
    // A change that doesn't apply takes no lock and saves nothing.
    const writes = stash.writes();
    assert.equal(Q.serve({ change: { op: 'toggleScene', id: '2', want: true } }, stash.gqlDo, 'me').status, 'skipped');
    assert.equal(stash.writes(), writes);
    // No change: the queue as stored.
    assert.deepEqual(JSON.parse(Q.serve({}, stash.gqlDo, 'me').queue), ['1', A, '2']);
});

test('the backend answers with the queue as stored, keys in their order', () => {
    // Stash's GraphQL would sort the keys of objects it hands back, so the
    // queue goes as JSON text, and Undo's `expect` matches it.
    const stash = fakeStash([{ type: 'filter', filter: { tagId: '5' } }]);
    const out = Q.serve({ change: { op: 'toggleScene', id: '2', want: true } }, stash.gqlDo, 'me');
    assert.equal(typeof out.queue, 'string');
    const { items } = Q.answerOf(out);
    const back = Q.serve({ change: { op: 'replace', expect: JSON.stringify(items), items: [] } }, stash.gqlDo, 'me');
    assert.equal(back.status, 'written');
});

test('the backend waits for a change holding the lock, then makes its own on top', () => {
    // Another change holds the lock, and saves its own change while this
    // one waits; then lets the lock go.
    const t = { now: 1000 };
    const stash = fakeStash(['1'], { clock: () => t.now });
    stash.set({ queueLock: `other@${t.now}` });
    let waits = 0;
    const sleep = () => {
        waits++;
        t.now += 10;
        if (waits === 3) stash.set({ queue: JSON.stringify(['1', '9']), queueLock: '' });
    };
    const out = Q.serve({ change: { op: 'toggleScene', id: '2', want: true } }, stash.gqlDo, 'me', sleep, () => t.now);
    assert.equal(out.status, 'written');
    assert.deepEqual(stash.stored(), ['1', '9', '2']);
    assert.ok(waits >= 3);
});

test('the backend: two taking the lock at once, the later one has it', () => {
    // While this one waits to be sure of the lock, another takes it over:
    // this one waits for it, and makes its change on top of the other's.
    const t = { now: 1000 };
    const stash = fakeStash(['1']);
    let taken = false;
    const sleep = () => {
        t.now += 40;
        const lock = stash.config().queueLock || '';
        if (!taken && lock.startsWith('me@')) {
            taken = true;
            stash.set({ queueLock: `other@${t.now}` });
        } else if (taken && lock.startsWith('other@')) {
            stash.set({ queue: JSON.stringify(['1', '8']), queueLock: '' });   // the other's change, its lock let go
        }
    };
    const out = Q.serve({ change: { op: 'toggleScene', id: '2', want: true } }, stash.gqlDo, 'me', sleep, () => t.now);
    assert.equal(out.status, 'written');
    assert.deepEqual(stash.stored(), ['1', '8', '2']);
});

test('the backend takes a lock left by a change that died, and gives up on one held too long', () => {
    const t = { now: 100000 };
    const stash = fakeStash(['1']);
    stash.set({ queueLock: `dead@${t.now - 5000}` });
    const out = Q.serve({ change: { op: 'toggleScene', id: '2', want: true } }, stash.gqlDo, 'me', () => { t.now += 40; }, () => t.now);
    assert.equal(out.status, 'written');
    // A lock that is always fresh (another change forever busy): an error, nothing written.
    const busy = fakeStash(['1']);
    const sleep = () => { t.now += 50; busy.set({ queueLock: `other@${t.now}` }); };
    busy.set({ queueLock: `other@${t.now}` });
    assert.throws(() => Q.serve({ change: { op: 'toggleScene', id: '2', want: true } }, busy.gqlDo, 'me', sleep, () => t.now), /^Error: multiView: the queue stayed busy/);
    assert.deepEqual(busy.stored(), ['1']);
});

test('the backend in Stash: its answer is Output, or an Error that says it is ours', () => {
    const calls = [];
    const config = { queue: '["1"]' };
    const gql = {
        Do(q, v) {
            calls.push(q);
            if (q.includes('configurePlugin')) { Object.keys(config).forEach(k => delete config[k]); Object.assign(config, v.input); return {}; }
            return { configuration: { plugins: { multiView: { ...config } } } };
        },
    };
    globalThis.util = { Sleep() {} };
    try {
        const ok = Q.serveStash({ Args: { change: '{"op":"toggleScene","id":"2","want":true}' } }, gql);
        assert.deepEqual(JSON.parse(ok.Output.queue), ['1', '2']);
        const bad = Q.serveStash({ Args: { change: '{"op":"nope"}' } }, gql);
        assert.match(bad.Error, /^multiView: no such change/);
        const broken = Q.serveStash({ Args: {} }, { Do() { throw new Error('connection refused'); } });
        assert.equal(broken.Error, 'multiView: connection refused');
    } finally { delete globalThis.util; }
});

test('in Stash\'s engine the file\'s last value is the backend\'s answer', () => {
    // As Stash runs it: no window, no module, `input` and `gql` given.
    const config = { queue: '["1"]' };
    const ctx = vm.createContext({
        input: { Args: { change: '{"op":"clear"}' } },
        util: { Sleep() {} },
        gql: { Do(q, v) { if (q.includes('configurePlugin')) { Object.keys(config).forEach(k => delete config[k]); Object.assign(config, v.input); return {}; } return { configuration: { plugins: { multiView: { ...config } } } }; } },
    });
    const out = vm.runInContext(fs.readFileSync(SRC, 'utf8'), ctx);
    assert.equal(out.Output.status, 'written');
    assert.equal(config.queue, '[]');
});

test('the hooks: a scene or a clip deleted in Stash comes off the wall', () => {
    const stash = fakeStash(['5', A, '7', '5', IMG(3)]);
    // Every tile of the scene goes.
    let out = Q.serve({ hookContext: { type: 'Scene.Destroy.Post', id: 5, input: { id: '5' } } }, stash.gqlDo, 'me');
    assert.equal(out.status, 'written');
    assert.deepEqual(stash.stored(), [A, '7', IMG(3)]);
    // A clip, the same.
    Q.serve({ hookContext: { type: 'Image.Destroy.Post', id: '3' } }, stash.gqlDo, 'me');
    assert.deepEqual(stash.stored(), [A, '7']);
    // One not on the wall takes no lock and writes nothing; nor does another hook.
    const writes = stash.writes();
    assert.equal(Q.serve({ hookContext: { type: 'Scene.Destroy.Post', id: '99' } }, stash.gqlDo, 'me').status, 'skipped');
    assert.equal(Q.serve({ hookContext: { type: 'Scene.Update.Post', id: '7' } }, stash.gqlDo, 'me').status, 'skipped');
    assert.equal(Q.serve({ hookContext: { type: 'Scene.Destroy.Post' } }, stash.gqlDo, 'me').status, 'skipped');
    assert.equal(stash.writes(), writes);
    assert.deepEqual(stash.stored(), [A, '7']);
});
