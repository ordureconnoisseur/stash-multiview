// multiView's queue without the page: what the stored queue holds, where a
// tile's slot is in it, the changes the player makes to it, and the
// read-modify-write of Stash's plugin config that keeps it. Nothing here
// touches the DOM. index.html loads it before multiView-player.js, as the
// one global `multiViewQueue`; the tests (test/queue.test.js) require it.
(function () {
    'use strict';

    // The most tiles on a wall: scenes, filter slots and clips together.
    const MAX_TILES = 16;

    // ── Items and tile keys ─────────────────────────────────────────────
    // The stored queue (configuration.plugins.multiView.queue, a JSON
    // string) holds scene ids as strings, filter slots
    // {type: 'filter', filter: {...}} and image clips. On the wall each item
    // is a tile, and each tile has a key.

    // Image clips. A queued image is {type: 'image', id, filter}. Its filter
    // (performer 0) matches no scene, so a client that doesn't know image
    // entries (an older player, the iOS app) resolves the slot to nothing
    // rather than to a random scene. Its tile is keyed `image:<id>`, which no
    // scene id can be.
    const IMAGE_KEY_PREFIX = 'image:';
    const isImageItem = it => !!it && typeof it === 'object' && it.type === 'image' && it.id != null;
    const isImageKey = id => typeof id === 'string' && id.startsWith(IMAGE_KEY_PREFIX);
    const imageKey = imageId => IMAGE_KEY_PREFIX + imageId;
    const imageIdOf = key => key.slice(IMAGE_KEY_PREFIX.length);
    // The tile key of a queue item that always shows the same thing (a scene
    // or an image), or null for a filter slot.
    const fixedKeyOf = item => typeof item === 'string' ? item : (isImageItem(item) ? imageKey(String(item.id)) : null);

    // The same scene on more than one tile (a loop on each, say): the stored
    // queue holds its id once for each, and each tile gets a key of its own,
    // the id for the first and `<id>~<n>` after it, which no scene id can be.
    // sceneOf gives the scene (or image, or nothing) behind any key.
    const sceneOf = key => String(key).replace(/~\d+$/, '');
    const copyKey = (id, n) => n > 1 ? `${id}~${n}` : String(id);

    // A source that finds nothing keeps its tile, dark, keyed `none:<n>`,
    // which no scene id can be. The player numbers them.
    const NONE_KEY_PREFIX = 'none:';
    const isNoneKey = id => typeof id === 'string' && id.startsWith(NONE_KEY_PREFIX);

    // ── Reading and writing the stored queue ────────────────────────────
    // A queue edited by hand can hold a null: it is skipped.
    const withoutNulls = q => Array.isArray(q) ? q.filter(it => it != null) : q;

    // The stored queue from its JSON text. No text, text that isn't JSON
    // and JSON that isn't a list are all an empty queue.
    function parseQueue(raw) {
        try { const a = JSON.parse(raw || '[]'); return Array.isArray(a) ? withoutNulls(a) : []; }
        catch { return []; }
    }

    // The queue in Stash's answer to `{ configuration { plugins } }`. A
    // failed read must not look like an empty queue: callers write their
    // change on top of it (wiping the queue) or render it (an empty wall).
    // So it throws, and they keep the cache and skip the write. A config
    // that has no queue in it yet is an empty queue.
    function queueFromReply(ok, reply) {
        const plugins = reply?.data?.configuration?.plugins;
        if (!ok || reply?.errors?.length || !plugins) throw new Error('multiView: config read failed');
        return parseQueue(plugins.multiView?.queue);
    }

    // Throws when Stash refused the write, so no caller takes it as done.
    function checkWriteReply(ok, reply) {
        if (!ok || !reply || reply.errors?.length) throw new Error('multiView: config write failed');
    }

    // The stored queue read and written over Stash's GraphQL with
    // `request`, the page's fetch (a fake one in the tests).
    function configIO(request) {
        const post = body => request('/graphql', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        return {
            async read() {
                const r = await post({ query: '{ configuration { plugins } }' });
                return queueFromReply(r.ok, await r.json());
            },
            async write(q) {
                const r = await post({
                    query: 'mutation($input: Map!) { configurePlugin(plugin_id: "multiView", input: $input) }',
                    variables: { input: { queue: JSON.stringify(q) } }
                });
                checkWriteReply(r.ok, await r.json().catch(() => null));
            },
        };
    }

    // ── The store ───────────────────────────────────────────────────────
    // The queue is shared with the Stash scene-list plugin, binge web,
    // binge-iOS, and multiview-ios. Config is authoritative; the cache
    // (localStorage, in the player) is a local copy. The player seeds the
    // cache from config on load, polls it, and writes its own changes back
    // to config read-modify-write, so it never clobbers a concurrent change
    // from another client.
    // `read()` gives the stored queue, and throws when the read failed.
    // `write(q)` throws when Stash refused it. `cache` has get() and
    // set(text) for the cache's JSON text.
    function createStore({ read, write, cache }) {
        // Writes in flight: a seed skips while there are any, so it can't
        // put a not-yet-committed config in the cache and revert our own
        // just-made change. `begun` counts every one ever started, so a seed
        // whose read was already out when one began drops what it read:
        // that can be the queue from before the change.
        let pending = 0;
        let begun = 0;

        // The cache, read on every change and render.
        function cached() {
            try { return withoutNulls(JSON.parse(cache.get() || '[]')); }
            catch { return []; }
        }

        function saveCached(q) {
            cache.set(JSON.stringify(q));
        }

        // Read-modify-write the stored queue (one pass: read fresh, apply
        // `mutator` to a copy, write, so a concurrent add elsewhere is
        // kept). The cache gets the result. `mutator` gives the new queue,
        // or null to leave it as it is.
        // Returns 'written', 'skipped' (the mutator gave null: the cache gets
        // what was read) or 'failed' (the read or the write failed: nothing
        // is written, and the cache is left as it was).
        async function mutate(mutator) {
            pending++;
            begun++;
            try {
                let items;
                try { items = await read(); }
                catch { return 'failed'; }
                const next = mutator(items.slice());
                if (next === null) { saveCached(items); return 'skipped'; }
                try { await write(next); } catch { return 'failed'; }
                saveCached(next);
                return 'written';
            } finally { pending--; }
        }

        // Seed or refresh the cache from config. True if the cache changed
        // (so the caller can re-resolve and re-render the wall). A failed
        // read keeps the cache, and so does one that crossed a write.
        async function seed() {
            const at = begun;
            try {
                const q = await read();
                if (begun !== at || pending > 0) return false;
                const next = JSON.stringify(q);
                if (next !== cache.get()) {
                    cache.set(next);
                    return true;
                }
            } catch { /* offline: keep the cache */ }
            return false;
        }

        return { read, cached, saveCached, mutate, seed, busy: () => pending > 0 };
    }

    // ── Slots ───────────────────────────────────────────────────────────
    // What makes two slots the same: the filter. `roll`, which 3.16 wrote on
    // Roulette's slots, is still read but means nothing: those tiles label
    // as any other with the same filter.
    function slotKey(item) {
        return JSON.stringify(item.filter || {});
    }

    // Same slot? Compared by slotKey, as planPreserving does.
    function sameFilter(a, b) {
        return !!a && !!b && slotKey(a) === slotKey(b);
    }

    // `queue` below is the wall: its tile keys in order. `backing` is the
    // tiles that follow a source: tile key -> the filter item it follows.

    // Which of its scene's tiles that stay this one is, in wall order, from 0.
    function copyRank(queue, backing, id) {
        const s = sceneOf(id);
        let n = 0;
        for (const k of queue) {
            if (k === id) return n;
            if (typeof k === 'string' && !backing.has(k) && sceneOf(k) === s) n++;
        }
        return 0;
    }

    // A tile's slot, as slotIndexFor finds it in a stored queue: the tile's
    // key, the filter item it follows (undefined for a tile that stays) and
    // its rank among the tiles that match the same stored items.
    function slotRef(queue, backing, id) {
        const filterItem = backing.get(id);
        const idx = queue.indexOf(id);
        const rank = filterItem
            ? queue.slice(0, idx).filter(q => sameFilter(backing.get(q), filterItem)).length
            : copyRank(queue, backing, id);
        return { id, filterItem, rank };
    }

    // Where a tile's slot (a slotRef) sits in a stored queue (the local cache
    // or config), or -1. A scene id matches by value. A filter-backed tile
    // matches the n-th slot with its filter, n being its rank among the
    // tiles sharing that filter: identical slots are interchangeable, but
    // their order is the wall's order. The tile's own index on the wall is
    // no use here: Add adds tiles before the cache catches up, and another
    // client can change the stored queue, so the two drift apart.
    // A scene on more than one tile is matched the same way: the n-th
    // stored copy for its n-th tile that stays (copyRank).
    function slotIndexFor(items, { id, filterItem, rank }) {
        if (!filterItem) {
            const scene = sceneOf(id);
            let seen = 0, last = -1;
            for (let i = 0; i < items.length; i++) {
                if (fixedKeyOf(items[i]) !== scene) continue;
                if (seen === rank) return i;
                seen++; last = i;
            }
            return last;
        }
        let seen = 0, last = -1;
        for (let i = 0; i < items.length; i++) {
            const it = items[i];
            if (typeof it !== 'object' || it === null || isImageItem(it) || !sameFilter(it, filterItem)) continue;
            if (seen === rank) return i;
            seen++; last = i;
        }
        return last;   // fewer such slots than expected (queue changed): drop the last
    }

    // ── Changes ─────────────────────────────────────────────────────────
    // Each changes `items`, a stored queue, in place (a mutator for
    // mutate() gets a copy of its own) and gives what it did, for Undo, or
    // null when it can't: the tile's slot isn't there, or the wall is full.
    // A tile's slot is its slotRef.

    // The tile's slot goes. Gives where it was and what it held.
    function removeSlot(items, ref) {
        const at = slotIndexFor(items, ref);
        if (at < 0) return null;
        const entry = items[at];
        items.splice(at, 1);
        return { at, entry };
    }

    // Two tiles' slots change places. Gives the two places.
    function swapSlots(items, a, b) {
        const ka = slotIndexFor(items, a);
        const kb = slotIndexFor(items, b);
        if (ka < 0 || kb < 0 || ka === kb) return null;
        [items[ka], items[kb]] = [items[kb], items[ka]];
        return [ka, kb];
    }

    // `entry` over the tile's slot. Gives where, and what was there.
    function writeSlot(items, ref, entry) {
        const at = slotIndexFor(items, ref);
        if (at < 0) return null;
        const was = items[at];
        items[at] = entry;
        return { at, was };
    }

    // `make()` over each tile's slot, every one found before any is written
    // over. Gives [where, what was there] for each place, none twice: an
    // empty list when no slot was there.
    function writeSlots(items, refs, make) {
        const was = [];
        for (const r of refs) {
            const k = slotIndexFor(items, r);
            if (k >= 0 && !was.some(([j]) => j === k)) was.push([k, items[k]]);
        }
        for (const [k] of was) items[k] = make();
        return was;
    }

    // The tile's slot becomes two of `scene`: the tile, staying on it now,
    // and another tile of it after. Gives where, and what was there.
    function copySlot(items, ref, scene) {
        if (items.length >= MAX_TILES) return null;
        const at = slotIndexFor(items, ref);
        if (at < 0) return null;
        const was = items[at];
        items.splice(at, 1, scene, scene);
        return { at, was };
    }

    // `entry` after the tile's slot, or at the end when it isn't there.
    // Gives where it went.
    function insertAfterSlot(items, ref, entry) {
        if (items.length >= MAX_TILES) return null;
        const k = slotIndexFor(items, ref);
        const at = k < 0 ? items.length : k + 1;
        items.splice(at, 0, entry);
        return { at };
    }

    // Up to `count` new slots, `make()` each, at the end, as room allows.
    // Gives where they start and how many went in.
    function appendSlots(items, count, make) {
        const k = Math.min(count, MAX_TILES - items.length);
        if (k <= 0) return null;
        const at = items.length;
        for (let i = 0; i < k; i++) items.push(make());
        return { at, k };
    }

    // ── Resolving the wall ──────────────────────────────────────────────
    // A stored queue becomes the wall's tile keys in two steps: these plan
    // which item gets which key, and the player then finds scenes for the
    // filter slots left (fillFilterSlots, which asks Stash). Each gives
    // `out`, a key for each item (null for a filter slot still to fill),
    // and `slots`, the places of those.

    // A wall from scratch: a scene on more than one tile is numbered in
    // order (copyKey).
    function planResolve(rawQueue) {
        const seen = new Map();
        const out = rawQueue.map(item => {
            if (typeof item !== 'string') return fixedKeyOf(item);
            const n = (seen.get(item) || 0) + 1;
            seen.set(item, n);
            return copyKey(item, n);
        });
        const slots = rawQueue.map((item, i) => fixedKeyOf(item) !== null ? -1 : i).filter(i => i >= 0);
        return { out, slots };
    }

    // Like planResolve, but reuses the wall's keys (`queue`, with its
    // `backing`) for the items still stored, so adding a scene from Stash
    // doesn't interrupt videos already playing. Gives `backing` too, the
    // new one for the filter slots it kept.
    function planPreserving(rawQueue, queue, backing) {
        // The pools go in wall order, so the n-th slot with a filter keeps
        // the n-th tile showing it, and render(), which never moves a tile,
        // agrees with `queue`. The backing's own order drifts: a tile that
        // moves on goes to its end, and a swap leaves it alone.
        const available = new Map();
        for (const id of new Set(queue)) {
            const item = backing.get(id);
            if (!item) continue;
            const key = slotKey(item);
            if (!available.has(key)) available.set(key, []);
            available.get(key).push(id);
        }
        const newBacking = new Map();
        const out = rawQueue.map(fixedKeyOf);
        // A scene on more than one tile: its tiles keep their keys in wall
        // order, as moving tiles do, and a new one gets a key no tile has
        // (so it is never taken for another's tile).
        const kept = new Map();
        for (const id of queue) {
            if (typeof id !== 'string' || isImageKey(id) || isNoneKey(id) || backing.has(id)) continue;
            const s = sceneOf(id);
            if (!kept.has(s)) kept.set(s, []);
            kept.get(s).push(id);
        }
        const used = new Set(queue);
        // Kept elsewhere (another tab or device): a tile following a source
        // and showing the scene turns in place, and no slot takes it after.
        const turned = new Set();
        rawQueue.forEach((item, i) => {
            if (typeof item !== 'string') return;
            const pool = kept.get(item);
            if (pool?.length) { out[i] = pool.shift(); return; }
            const moving = queue.find(k => backing.has(k) && !turned.has(k) && sceneOf(k) === item);
            if (moving) { out[i] = moving; turned.add(moving); return; }
            let n = 1;
            while (used.has(copyKey(item, n))) n++;
            out[i] = copyKey(item, n);
            used.add(out[i]);
        });
        for (const pool of available.values()) {
            for (let j = pool.length - 1; j >= 0; j--) if (turned.has(pool[j])) pool.splice(j, 1);
        }
        const slots = [];
        rawQueue.forEach((item, i) => {
            if (fixedKeyOf(item) !== null) return;
            const pool = available.get(slotKey(item));
            if (pool && pool.length > 0) {
                const id = pool.shift();
                newBacking.set(id, item);
                out[i] = id;
            } else {
                slots.push(i);
            }
        });
        return { out, slots, backing: newBacking };
    }

    const api = Object.freeze({
        MAX_TILES, NONE_KEY_PREFIX,
        isImageItem, isImageKey, imageKey, imageIdOf, fixedKeyOf, sceneOf, copyKey, isNoneKey,
        parseQueue, queueFromReply, checkWriteReply, configIO, createStore,
        slotKey, sameFilter, copyRank, slotRef, slotIndexFor,
        removeSlot, swapSlots, writeSlot, writeSlots, copySlot, insertAfterSlot, appendSlots,
        planResolve, planPreserving,
    });
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else globalThis.multiViewQueue = api;
})();
