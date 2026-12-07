(function () {
    'use strict';

    if (window.multiViewLoaded) return;
    window.multiViewLoaded = true;

    const STORAGE_KEY = 'stash-multiview-queue';
    const MODE_STORAGE_KEY = 'stash-multiview-picking-mode';
    const PLAYER_URL = '/plugin/multiView/assets/index.html';

    function getPickingMode() {
        return localStorage.getItem(MODE_STORAGE_KEY) === 'true';
    }

    function togglePickingMode() {
        const newState = !getPickingMode();
        localStorage.setItem(MODE_STORAGE_KEY, newState ? 'true' : 'false');
        applyPickingMode();
    }

    function applyPickingMode() {
        document.body.classList.toggle('mv-picking-mode', getPickingMode());
        document.querySelectorAll('.mv-picking-toggle-btn').forEach(btn => {
            btn.classList.toggle('active', getPickingMode());
            btn.title = getPickingMode() ? 'Disable Multiview Picking Mode' : 'Enable Multiview Picking Mode';
        });
        updateLauncher();
        injectFilterBtn();
        injectImageCardButtons();
        injectImagePageButton();
        announce();
    }

    const MAX_QUEUE = 16;

    // A queued image clip: {type: 'image', id, filter}. The filter matches no
    // scene (performer 0), so a player that predates image entries skips the
    // slot instead of filling it with a random scene.
    const isImageEntry = it => !!it && typeof it === 'object' && it.type === 'image';
    const imageEntry = id => ({ type: 'image', id: String(id), filter: { performerId: '0' } });
    const hasImage = (items, id) => items.some(it => isImageEntry(it) && String(it.id) === String(id));

    // ── Queue storage ────────────────────────────────────────────────
    // The queue is SHARED across four clients (this plugin, the player,
    // binge web, binge-iOS, multiview-ios). The single source of truth is
    // Stash's plugin config (configuration.plugins.multiView.queue);
    // localStorage is only a fast local cache, always reconciled FROM
    // config. Every mutation is a read-modify-write of config so a
    // concurrent change from another client is never clobbered.

    // Fast synchronous read of the local cache — for rendering buttons.
    function getQueue() {
        try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); }
        catch { return []; }
    }

    async function fetchConfigQueue() {
        const r = await fetch('/graphql', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: '{ configuration { plugins } }' })
        });
        const j = await r.json();
        const plugins = j?.data?.configuration?.plugins;
        // A failed read must not look like an empty queue: callers write
        // their change on top of it (wiping the queue) or render it (an
        // empty wall). Throw so they keep the cache and skip the write.
        if (!r.ok || j?.errors?.length || !plugins) throw new Error('multiView: config read failed');
        const raw = plugins.multiView?.queue;
        try { const a = JSON.parse(raw || '[]'); return Array.isArray(a) ? a : []; }
        catch { return []; }
    }

    // Throws when Stash refused the write, so no caller takes it as done.
    async function writeConfigQueue(q) {
        const r = await fetch('/graphql', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                query: 'mutation($input: Map!) { configurePlugin(plugin_id: "multiView", input: $input) }',
                variables: { input: { queue: JSON.stringify(q) } }
            })
        });
        const j = await r.json().catch(() => null);
        if (!r.ok || !j || j.errors?.length) throw new Error('multiView: config write failed');
    }

    // Reflect a queue into the local cache + refresh all UI.
    function reflectQueue(q) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(q));
        updateAllButtons();
        updateLauncher();
        const fb = document.getElementById('mv-filter-add-btn');
        if (fb) updateFilterBtn(fb);
        announce();
    }

    // Tell themes and other plugins that the wall or the picking preference
    // changed, so none has to poll: a `multiview:change` event on window,
    // once per change, with both in its detail.
    let announced = null;
    function announce() {
        const now = (localStorage.getItem(STORAGE_KEY) || '[]') + '|' + getPickingMode();
        if (now === announced) return;
        announced = now;
        window.dispatchEvent(new CustomEvent('multiview:change', { detail: { queue: getQueue(), picking: getPickingMode() } }));
    }

    // Pull the authoritative queue from config into the local cache.
    // Cheap; called on load, on a poll, on visibility, and on the
    // cross-tab storage event so the buttons always reflect reality.
    let syncing = false;
    async function syncFromConfig() {
        if (syncing) return;
        syncing = true;
        try {
            const q = await fetchConfigQueue();
            if (JSON.stringify(q) !== localStorage.getItem(STORAGE_KEY)) reflectQueue(q);
        } catch { /* offline / transient — keep the cache */ }
        finally { syncing = false; }
    }

    // Apply a mutation to the LIVE config queue. `mutator(items)` returns
    // the new array, or null to abort (already-satisfied / rejected). For
    // scene toggles, pass {verify, want} to read back and retry if a
    // concurrent writer clobbered our intent — idempotent set intents
    // converge. configurePlugin is last-write-wins with no CAS, so this
    // read-back-and-retry is what makes concurrency safe.
    // Returns 'written', 'skipped' (the mutator aborted) or 'failed'.
    async function mutateConfigQueue(mutator, opts) {
        opts = opts || {};
        for (let attempt = 0; attempt < 4; attempt++) {
            let items;
            try { items = await fetchConfigQueue(); }
            catch { return 'failed'; }
            const next = mutator(items.slice());
            if (next === null) { reflectQueue(items); return 'skipped'; }
            try { await writeConfigQueue(next); }
            catch { return 'failed'; }
            if (!('verify' in opts)) { reflectQueue(next); return 'written'; }
            let after;
            try { after = await fetchConfigQueue(); }
            catch { reflectQueue(next); return 'written'; }
            const present = typeof opts.verify === 'function' ? opts.verify(after) : after.includes(opts.verify);
            if (present === opts.want) { reflectQueue(after); return 'written'; }
            // Clobbered — loop and re-apply against the now-current queue.
        }
        try { reflectQueue(await fetchConfigQueue()); } catch { /* keep cache */ }
        return 'failed';
    }

    // Scenes and image clips: the tiles that always show the same thing.
    function getSceneCount() {
        return getQueue().filter(item => typeof item === 'string' || isImageEntry(item)).length;
    }

    function getFilterCount() {
        return getQueue().filter(item => typeof item === 'object' && item !== null && !isImageEntry(item)).length;
    }

    function parseCurrentFilter() {
        const path = window.location.pathname;
        const params = new URLSearchParams(window.location.search);
        const f = {};

        // Entity-scoped scene pages. On these routes Stash injects the
        // entity as an implicit criterion via its useXxxFilterHook —
        // there's no c-param, so we have to add it ourselves.
        const performerMatch = path.match(/^\/performers\/(\d+)\/scenes/);
        const tagMatch       = path.match(/^\/tags\/(\d+)\/scenes/);
        const studioMatch    = path.match(/^\/studios\/(\d+)\/scenes/);
        const groupMatch     = path.match(/^\/groups\/(\d+)\/scenes/);
        if (performerMatch) f.performerId = performerMatch[1];
        if (tagMatch)       f.tagId       = tagMatch[1];
        if (studioMatch)    f.studioId    = studioMatch[1];
        if (groupMatch)     f.groupId     = groupMatch[1];

        // Query-string filters (scenes browse page)
        if (params.get('q')) f.q = params.get('q');
        const cParams = params.getAll('c');
        if (cParams.length) f.c = cParams;

        return Object.keys(f).length ? f : null;
    }

    function countCurrentFilterSlots() {
        const f = parseCurrentFilter();
        if (!f) return 0;
        const key = JSON.stringify(f);
        return getQueue().filter(item =>
            typeof item === 'object' && item !== null && !isImageEntry(item) && JSON.stringify(item.filter) === key
        ).length;
    }

    function addFilterSlot() {
        const f = parseCurrentFilter();
        if (!f) return Promise.resolve('skipped');
        if (getQueue().length >= MAX_QUEUE) { alert('The Multiview wall is full: 16 tiles at most.'); return Promise.resolve('skipped'); }
        // Read-modify-write config so a concurrent change isn't clobbered.
        return mutateConfigQueue(items => {
            if (items.length >= MAX_QUEUE) return null;
            items.push({ type: 'filter', filter: f });
            return items;
        });
    }

    function isQueued(id) {
        return getQueue().includes(String(id));
    }

    function toggleScene(id) {
        id = String(id);
        const q0 = getQueue();
        const want = !q0.includes(id);   // intent = the inverse of what the user saw
        if (want && q0.length >= MAX_QUEUE) { alert('The Multiview wall is full: 16 tiles at most.'); return Promise.resolve('skipped'); }
        // Optimistic cache flip for instant button feedback.
        const q = q0.slice();
        if (want) q.push(id); else { const i = q.indexOf(id); if (i >= 0) q.splice(i, 1); }
        reflectQueue(q);
        // Apply the set intent to the live config, verifying it stuck.
        return mutateConfigQueue(items => {
            const present = items.includes(id);
            if (want === present) return null;             // already satisfied
            if (want) { if (items.length >= MAX_QUEUE) return null; items.push(id); }
            else { const k = items.indexOf(id); if (k >= 0) items.splice(k, 1); }
            return items;
        }, { verify: id, want });
    }

    // Remove the item the caller saw at `index`. Matched by value, not by
    // place alone, so a change from the player, binge or the iOS app in
    // between cannot make it remove a different item.
    function removeAt(index) {
        const seen = getQueue()[index];
        if (seen === undefined) return Promise.resolve('skipped');
        const key = JSON.stringify(seen);
        return mutateConfigQueue(items => {
            const k = JSON.stringify(items[index]) === key ? index : items.findIndex(x => JSON.stringify(x) === key);
            if (k < 0) return null;
            items.splice(k, 1);
            return items;
        });
    }

    function isImageQueued(id) {
        return hasImage(getQueue(), id);
    }

    // As toggleScene, for an image clip.
    function toggleImage(id) {
        id = String(id);
        const q0 = getQueue();
        const want = !hasImage(q0, id);
        if (want && q0.length >= MAX_QUEUE) { alert('The Multiview wall is full: 16 tiles at most.'); return; }
        const dropImage = items => items.filter(it => !(isImageEntry(it) && String(it.id) === id));
        reflectQueue(want ? [...q0, imageEntry(id)] : dropImage(q0));
        mutateConfigQueue(items => {
            if (want === hasImage(items, id)) return null;
            if (!want) return dropImage(items);
            if (items.length >= MAX_QUEUE) return null;
            items.push(imageEntry(id));
            return items;
        }, { verify: items => hasImage(items, id), want });
    }

    // Which images are clips (a video file, GIFs included), by image id. Only
    // clips get a button: a still has nothing to play. Looked up in one
    // request per batch of new cards.
    const clipStatus = new Map();   // image id -> true / false
    const clipPending = new Set();

    async function lookupClips(ids) {
        const want = [...new Set(ids)].filter(id => /^\d+$/.test(id) && !clipStatus.has(id) && !clipPending.has(id));
        if (!want.length) return;
        want.forEach(id => clipPending.add(id));
        let data = null;
        try {
            const query = '{ ' + want.map(id => `i${id}: findImage(id: "${id}") { visual_files { __typename } }`).join(' ') + ' }';
            const r = await fetch('/graphql', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ query })
            });
            data = (await r.json())?.data || null;
        } catch { /* no buttons for these; a reload asks again */ }
        want.forEach(id => {
            clipPending.delete(id);
            clipStatus.set(id, data?.['i' + id]?.visual_files?.[0]?.__typename === 'VideoFile');
        });
        injectImageCardButtons();
        injectImagePageButton();
    }

    // ?"??"? Picking Toggle Button ?"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"?

    function createPickingToggleBtn() {
        const btn = document.createElement('button');
        btn.className = 'btn btn-secondary mv-picking-toggle-btn' + (getPickingMode() ? ' active' : '');
        btn.title = getPickingMode() ? 'Disable Multiview Picking Mode' : 'Enable Multiview Picking Mode';
        btn.innerHTML = GRID_ICON_SVG;
        btn.addEventListener('click', e => {
            e.preventDefault();
            togglePickingMode();
        });
        return btn;
    }

    // The picking toggle belongs on lists of scene or image cards: the scenes
    // and images lists, those tabs of a performer, studio, tag or group, a
    // gallery, or any other page showing such cards (an entity page's default
    // tab). Performers and the other lists have a zoom slider too, but picking
    // there does nothing.
    function isPickingToggleAllowedHere() {
        const p = window.location.pathname;
        if (/^\/(scenes|images)\/\d+/.test(p)) return false;
        if (/^\/(scenes|images)\/?$/.test(p)) return true;
        if (/^\/(performers|studios|tags|groups)\/\d+\/scenes\/?$/.test(p)) return true;
        if (/^\/(performers|studios|tags)\/\d+\/images\/?$/.test(p)) return true;
        return !!document.querySelector('.scene-card, .image-card');
    }

    function injectPickingModeToggle() {
        if (!isPickingToggleAllowedHere()) {
            document.getElementById('mv-picking-standalone')?.remove();
            document.querySelectorAll('.mv-picking-toggle-btn').forEach(b => b.remove());
            return;
        }

        const zoomSlider = document.querySelector('input[type="range"]');
        if (!zoomSlider) {
            document.getElementById('mv-picking-standalone')?.remove();
            return;
        }

        document.getElementById('mv-picking-standalone')?.remove();
        document.querySelectorAll('.pagination .mv-picking-toggle-btn').forEach(b => b.remove());

        // Anchor: last btn-group before the zoom slider (the display-mode group).
        const allGroups = [...document.querySelectorAll('.btn-group')];
        const lastBtnGroup = allGroups.reverse().find(g =>
            g.compareDocumentPosition(zoomSlider) & Node.DOCUMENT_POSITION_FOLLOWING
        );

        // Place the toggle as a SIBLING after the btn-group instead of inside it.
        // Themes commonly hide / replace the display-mode btn-group (e.g. with a
        // chevron dropdown) and the toggle would get hidden along with it; placing
        // it outside keeps it visible and avoids cross-plugin "rescue" hacks.
        let targetParent, insertBefore;
        if (lastBtnGroup) {
            targetParent = lastBtnGroup.parentElement;
            insertBefore = lastBtnGroup.nextSibling;
        } else {
            targetParent = zoomSlider.parentElement;
            insertBefore = zoomSlider;
        }
        if (!targetParent) return;

        // If the toggle already sits at the right spot, no-op.
        const existing = targetParent.querySelector(':scope > .mv-picking-toggle-btn');
        if (existing) return;

        // Otherwise clean any orphaned instances (e.g. inside a re-rendered group)
        // and inject fresh at the stable location.
        document.querySelectorAll('.mv-picking-toggle-btn').forEach(b => b.remove());
        targetParent.insertBefore(createPickingToggleBtn(), insertBefore);
    }

    // ?"??"? Card buttons ?"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"?

    function injectCardButtons() {
        document.querySelectorAll('.scene-card').forEach(card => {
            if (card.querySelector('.mv-add-btn')) return;

            const link = card.querySelector('a[href*="/scenes/"]');
            if (!link) return;
            const match = link.getAttribute('href').match(/\/scenes\/(\d+)/);
            if (!match) return;
            const id = match[1];

            const btn = document.createElement('button');
            btn.className = 'mv-add-btn' + (isQueued(id) ? ' mv-queued' : '');
            btn.dataset.sceneId = id;
            btn.title = 'Add to Multiview';
            btn.innerHTML = isQueued(id) ? CHECK_SVG : PLUS_ICON_SVG;

            btn.addEventListener('click', e => {
                e.preventDefault();
                e.stopPropagation();
                toggleScene(id);
                btn.innerHTML = isQueued(id) ? CHECK_SVG : PLUS_ICON_SVG;
                btn.classList.toggle('mv-queued', isQueued(id));
            });

            card.style.position = 'relative';
            card.appendChild(btn);
        });
    }

    // Image cards get the same button, on clips only. The lookup waits for
    // picking mode, so browsing images otherwise costs no extra requests.
    function injectImageCardButtons() {
        if (!getPickingMode()) return;
        const unknown = [];
        document.querySelectorAll('.image-card').forEach(card => {
            if (card.querySelector('.mv-add-btn')) return;
            const link = card.querySelector('a[href*="/images/"]');
            const match = link && link.getAttribute('href').match(/\/images\/(\d+)/);
            if (!match) return;
            const id = match[1];
            const clip = clipStatus.get(id);
            if (clip === undefined) { unknown.push(id); return; }
            if (!clip) return;

            const btn = document.createElement('button');
            btn.className = 'mv-add-btn' + (isImageQueued(id) ? ' mv-queued' : '');
            btn.dataset.imageId = id;
            btn.title = 'Add to Multiview';
            btn.innerHTML = isImageQueued(id) ? CHECK_SVG : PLUS_ICON_SVG;
            btn.addEventListener('click', e => {
                e.preventDefault();
                e.stopPropagation();
                toggleImage(id);   // reflectQueue() refreshes this button
            });

            card.style.position = 'relative';
            card.appendChild(btn);
        });
        if (unknown.length) lookupClips(unknown);
    }

    // ?"??"? Scene detail page button ?"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"?

    function injectScenePageButton() {
        const match = window.location.pathname.match(/^\/scenes\/(\d+)/);
        if (!match || window.location.pathname.includes('/edit')) return;
        const id = match[1];
        if (document.getElementById('mv-scene-btn')) return;

        // Append to the toolbar itself, not into one of its groups: themes
        // such as Refract hide the groups and draw their own strip, which
        // would hide a button placed inside one.
        const toolbar = document.querySelector('.scene-toolbar');
        if (!toolbar) return;

        const btn = document.createElement('button');
        btn.id = 'mv-scene-btn';
        btn.className = 'mv-scene-page-btn btn btn-secondary' + (isQueued(id) ? ' active' : '');
        btn.title = isQueued(id) ? 'Remove from Multiview' : 'Add to Multiview';
        btn.innerHTML = GRID_ICON_SVG;

        // Read the scene id at click time: Stash keeps the scene page (and
        // this button) mounted when going from one scene to another, so an
        // id captured at creation would toggle the previous scene.
        btn.addEventListener('click', () => {
            const m = window.location.pathname.match(/^\/scenes\/(\d+)/);
            if (!m) return;
            toggleScene(m[1]);   // reflectQueue() refreshes this button
        });

        toolbar.appendChild(btn);
    }

    // The image page gets the button when the image is a clip.
    function currentImageId() {
        const m = window.location.pathname.match(/^\/images\/(\d+)/);
        return m && !window.location.pathname.includes('/edit') ? m[1] : null;
    }

    // Like the clip cards' buttons, it comes with picking mode, so browsing
    // images otherwise costs no lookups.
    function injectImagePageButton() {
        const id = currentImageId();
        let btn = document.getElementById('mv-image-btn');
        // Stash keeps the image page mounted from one image to the next, so
        // the button can outlive the clip it was made for: it goes until
        // this image is known to be a clip.
        const clip = id && getPickingMode() ? clipStatus.get(id) : false;
        if (clip === undefined) { btn?.remove(); lookupClips([id]); return; }
        if (!clip) { btn?.remove(); return; }
        if (!btn) {
            const toolbar = document.querySelector('.image-toolbar');
            if (!toolbar) return;
            btn = document.createElement('button');
            btn.id = 'mv-image-btn';
            btn.className = 'mv-scene-page-btn btn btn-secondary';
            btn.innerHTML = GRID_ICON_SVG;
            btn.addEventListener('click', () => {
                const cur = currentImageId();
                if (cur) toggleImage(cur);
            });
            toolbar.appendChild(btn);
        }
        const queued = isImageQueued(id);
        btn.classList.toggle('active', queued);
        btn.title = queued ? 'Remove from Multiview' : 'Add to Multiview';
    }

    // ?"??"? Update all existing card buttons ?"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"?

    function updateAllButtons() {
        document.querySelectorAll('.mv-add-btn').forEach(btn => {
            const queued = btn.dataset.imageId ? isImageQueued(btn.dataset.imageId) : isQueued(btn.dataset.sceneId);
            btn.innerHTML = queued ? CHECK_SVG : PLUS_ICON_SVG;
            btn.classList.toggle('mv-queued', queued);
        });
        const sceneBtn = document.getElementById('mv-scene-btn');
        if (sceneBtn) {
            const m = window.location.pathname.match(/^\/scenes\/(\d+)/);
            if (m) {
                const queued = isQueued(m[1]);
                sceneBtn.classList.toggle('active', queued);
                sceneBtn.title = queued ? 'Remove from Multiview' : 'Add to Multiview';
            }
        }
        if (document.getElementById('mv-image-btn')) injectImagePageButton();
    }

    // ?"??"? Floating launcher ?"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"?

    // Picking mode is opt-in, so when it's on the launcher follows the
    // user everywhere, single-scene page included. Its ✕ clears the wall
    // (with Undo) and shows only while there is something to clear: it no
    // longer turns picking mode off, which the toolbar toggle does.
    function isLauncherAllowedHere() {
        return true;
    }

    function updateLauncher() {
        let el = document.getElementById('mv-launcher');

        if (!isLauncherAllowedHere() || !getPickingMode()) {
            if (el) { el.remove(); replaceToast(); }
            return;
        }

        if (!el) {
            el = document.createElement('div');
            el.id = 'mv-launcher';
            el.innerHTML = `
                <button id="mv-open-btn" title="Open Multiview">${GRID_ICON_SVG}</button>
                <span id="mv-scene-count" class="mv-launcher-count"></span>
                <span id="mv-filter-count" class="mv-launcher-count mv-launcher-filter-count"></span>
                <button id="mv-clear-queue" title="Clear the wall">&times;</button>
            `;
            document.body.appendChild(el);
            toastSizer?.observe(el, { box: 'border-box' });
            document.getElementById('mv-open-btn').addEventListener('click', openWall);
            document.getElementById('mv-clear-queue').addEventListener('click', clearWall);
        }

        const sceneCount = getSceneCount();
        const filterCount = getFilterCount();
        const total = sceneCount + filterCount;

        const sceneEl = document.getElementById('mv-scene-count');
        const filterEl = document.getElementById('mv-filter-count');
        const clearBtn = document.getElementById('mv-clear-queue');

        // What each number counts, said in its tooltip.
        const clips = getQueue().filter(isImageEntry).length, scenes = sceneCount - clips;
        const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
        sceneEl.textContent = sceneCount;
        sceneEl.style.display = sceneCount ? '' : 'none';
        sceneEl.title = [scenes && plural(scenes, 'scene'), clips && plural(clips, 'clip')].filter(Boolean).join(' and ') + ' on the wall';
        filterEl.textContent = filterCount;
        filterEl.style.display = filterCount ? '' : 'none';
        filterEl.title = plural(filterCount, 'moving tile') + ' on the wall';
        clearBtn.style.display = total ? '' : 'none';
    }

    // Cache-bust the HTML itself so a stale cached index.html can't keep
    // pointing at old ?v= asset versions (browsers cache the navigation
    // document). Each launch fetches fresh markup.
    function openWall() {
        return window.open(PLAYER_URL + '?t=' + Date.now(), '_blank');
    }

    // Every tile off, with Undo in a note, as Play this list has. Undo puts
    // them back only while the wall is still empty.
    async function clearWall() {
        let cleared = null;
        const res = await mutateConfigQueue(items => {
            if (!items.length) return null;
            cleared = items;
            return [];
        });
        if (res === 'failed') { alert('Stash did not answer, so the Multiview wall was not cleared.'); return res; }
        if (res !== 'written' || !cleared) return res;
        showWallToast(`Cleared the wall: ${cleared.length} tile${cleared.length === 1 ? '' : 's'}.`, { previous: cleared, written: [] });
        return res;
    }

    // Writing text, even the same text, swaps the text node: a change the
    // page's MutationObserver sees, which runs the inject functions (and so
    // this) again, forever.
    function setText(el, text) {
        if (el.textContent !== text) el.textContent = text;
    }

    // ?"??"? Filter add button ?"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"?

    function updateFilterBtn(btn) {
        const count = countCurrentFilterSlots();
        if (!btn.querySelector('svg')) btn.insertAdjacentHTML('afterbegin', PLUS_ICON_SVG);
        let badge = btn.querySelector('.mv-filter-badge');
        if (count > 0) {
            if (!badge) { badge = document.createElement('span'); badge.className = 'mv-filter-badge'; btn.appendChild(badge); }
            setText(badge, String(count));
        } else if (badge) {
            badge.remove();
        }
        btn.title = count > 0
            ? `Add another moving tile for this filter (${count} on the wall)`
            : 'Add this search to Multiview as a moving tile';
        btn.classList.toggle('mv-filter-has-slots', count > 0);
    }

    // The filter-add button only makes sense when the page is currently
    // listing scenes. Whitelist the routes that primarily render scene
    // cards — the main scenes list and entity-scoped /scenes tabs for
    // performers/studios/tags/groups. /galleries, /images, /movies (no
    // longer a route in modern Stash), and other-tab routes are excluded.
    // The runtime .scene-card check catches /scenes/markers and tabs that
    // haven't finished rendering their cards yet.
    function isFilterAddBtnAllowedHere() {
        const p = window.location.pathname;
        if (/^\/scenes\/\d+/.test(p)) return false;
        const isScenesList   = /^\/scenes(\/|$)/.test(p);
        const isEntityScenes = /^\/(performers|studios|tags|groups)\/\d+\/scenes/.test(p);
        if (!isScenesList && !isEntityScenes) return false;
        return !!document.querySelector('.scene-card');
    }

    function injectFilterBtn() {
        if (!isFilterAddBtnAllowedHere() || !getPickingMode()) {
            document.getElementById('mv-filter-add-btn')?.remove();
            return;
        }

        if (document.getElementById('mv-filter-add-btn')) {
            updateFilterBtn(document.getElementById('mv-filter-add-btn'));
            return;
        }

        // Find insertion point: prefer Stash's filter toolbar btn-group, then filter button, then picking toggle
        const toolbarGroup = document.querySelector('.filtered-list-toolbar .btn-group');
        const filterBtn = document.querySelector('button.filter-button');
        const pickingToggle = document.querySelector('.mv-picking-toggle-btn');

        let container, insertRef;
        if (toolbarGroup) {
            container = toolbarGroup;
            insertRef = null; // appendChild
        } else if (filterBtn) {
            container = filterBtn.parentElement;
            insertRef = filterBtn.nextSibling;
        } else if (pickingToggle) {
            container = pickingToggle.parentElement;
            insertRef = pickingToggle.nextSibling;
        } else {
            return;
        }

        const btn = document.createElement('button');
        btn.id = 'mv-filter-add-btn';
        btn.className = 'btn btn-secondary mv-filter-add-btn';
        btn.type = 'button';
        updateFilterBtn(btn);
        btn.addEventListener('click', e => {
            e.preventDefault();
            addFilterSlot();
        });

        container.insertBefore(btn, insertRef);
    }

    // ── Play this list ──────────────────────────────────────────────────
    // A button after the picking toggle on a scenes list (the scenes page,
    // and the scenes tab of a performer, studio, tag or group) that opens
    // the player on what you are looking at. Scenes ticked with the list's
    // checkboxes play as they are. Otherwise the wall gets as many cells as
    // Roulette's count, each a list slot: this list's search and sort,
    // starting at the top of the page on screen, every cell moving on down
    // the list. Either way it replaces the queue; a note says so, with Undo.
    const ROULETTE_COUNT_KEY = 'stash-multiview-roulette-count';

    // The entity of a bare entity page (/performers/2), whose first tab is
    // its scenes; parseCurrentFilter covers /performers/2/scenes.
    function bareEntityFilter() {
        const m = window.location.pathname.match(/^\/(performers|studios|tags|groups)\/(\d+)\/?$/);
        if (!m) return null;
        const key = { performers: 'performerId', studios: 'studioId', tags: 'tagId', groups: 'groupId' }[m[1]];
        return { [key]: m[2] };
    }

    function isPlayListAllowedHere() {
        const p = window.location.pathname;
        if (/^\/scenes\/?$/.test(p) || /^\/(performers|studios|tags|groups)\/\d+\/scenes\/?$/.test(p)) return true;
        // A bare entity page counts while it is showing scene cards.
        return !!bareEntityFilter() && !!document.querySelector('.scene-card')
            && !document.querySelector('.image-card, .gallery-card, .performer-card');
    }

    // Scenes ticked on the page, in the order shown: Refract's scene grid,
    // Stash's own cards, or the list view's rows.
    function selectedSceneIds() {
        const ids = [];
        const add = el => {
            const href = el?.querySelector('a[href*="/scenes/"]')?.getAttribute('href') || '';
            const m = href.match(/\/scenes\/(\d+)/);
            if (m && !ids.includes(m[1])) ids.push(m[1]);
        };
        document.querySelectorAll('.scene-card').forEach(card => {
            if (card.querySelector('.refract-scenegrid-check[aria-checked="true"], input.card-check:checked')) add(card);
        });
        document.querySelectorAll('tr').forEach(row => {
            if (row.querySelector('td input[type="checkbox"]:checked')) add(row);
        });
        return ids;
    }

    function listCount() {
        const n = parseInt(localStorage.getItem(ROULETTE_COUNT_KEY) || '4', 10);
        return Math.max(1, Math.min(MAX_QUEUE, n || 4));
    }

    // This list as a slot: its search (as a filter slot takes it), its sort
    // and where the page on screen starts. Stash leaves sortdir out of the
    // URL when it is the sort's default (descending for date, else
    // ascending), and perPage when it is 40. A tag, studio or group page
    // takes in the scenes of its sub-tags (and so on) only when its
    // "include sub-... content" switch is on, kept in Stash's UI settings.
    function currentListSlot(ui) {
        const params = new URLSearchParams(window.location.search);
        const f = Object.assign({}, bareEntityFilter(), parseCurrentFilter());
        const sortby = params.get('sortby') || 'date';
        const sortdir = params.get('sortdir');
        f.sort = sortby;
        f.dir = sortdir ? (sortdir === 'desc' ? 'DESC' : 'ASC') : (sortby === 'date' ? 'DESC' : 'ASC');
        const page = Math.max(1, parseInt(params.get('p'), 10) || 1);
        const per = Math.max(1, parseInt(params.get('perPage'), 10) || 40);
        f.from = (page - 1) * per;
        const sub = f.tagId ? ui?.showChildTagContent : f.studioId ? ui?.showChildStudioContent : f.groupId ? ui?.showChildGroupContent : undefined;
        if (f.tagId || f.studioId || f.groupId) f.depth = sub ? -1 : 0;
        return f;
    }

    async function fetchUiConfig() {
        const r = await fetch('/graphql', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: '{ configuration { ui } }' })
        });
        const j = await r.json();
        if (!r.ok || j?.errors?.length) throw new Error('multiView: ui config read failed');
        return j?.data?.configuration?.ui || {};
    }

    function playListTitle() {
        const picked = selectedSceneIds().length;
        if (picked > MAX_QUEUE) return `Play the first ${MAX_QUEUE} of ${picked} ticked scenes in Multiview (replaces the tiles on the wall)`;
        if (picked) return `Play ${picked} ticked scene${picked === 1 ? '' : 's'} in Multiview (replaces the tiles on the wall)`;
        return 'Play this list in Multiview (replaces the tiles on the wall)';
    }

    function updatePlayListBtn(btn) {
        const picked = selectedSceneIds().length;
        const title = playListTitle();
        if (btn.title !== title) {
            btn.title = title;
            btn.setAttribute('aria-label', title);
        }
        let badge = btn.querySelector('.mv-play-list-count');
        if (picked) {
            if (!badge) { badge = document.createElement('span'); badge.className = 'mv-play-list-count'; btn.appendChild(badge); }
            setText(badge, String(Math.min(picked, MAX_QUEUE)));
        } else if (badge) {
            badge.remove();
        }
    }

    function injectPlayListBtn() {
        const toggle = document.querySelector('.mv-picking-toggle-btn');
        if (!toggle || !isPlayListAllowedHere()) {
            document.querySelectorAll('.mv-play-list-btn').forEach(b => b.remove());
            return;
        }
        let btn = toggle.nextElementSibling;
        if (!btn || !btn.classList.contains('mv-play-list-btn')) {
            document.querySelectorAll('.mv-play-list-btn').forEach(b => b.remove());
            btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn btn-secondary mv-play-list-btn';
            // The Multiview mark with a play triangle for one of its tiles,
            // so it is told apart from the picking toggle next to it (the
            // plain mark), from a display-mode grid and from Stash's Play.
            // The name goes with it where the toolbar has room.
            btn.innerHTML = PLAY_LIST_ICON_SVG + '<span class="mv-play-list-label">Multiview</span>';
            btn.addEventListener('click', e => {
                e.preventDefault();
                playThisList();
            });
            toggle.after(btn);
        }
        updatePlayListBtn(btn);
    }

    // The player keeps where each list has got to in this browser
    // (`stash-multiview-cursor`, keyed by the list). A list sent again
    // starts from the page it was sent from, not where the wall had got to.
    function forgetListPlace(slot) {
        if (!slot) return;
        try {
            const places = JSON.parse(localStorage.getItem('stash-multiview-cursor') || '{}');
            if (!places || typeof places !== 'object' || !(JSON.stringify(slot) in places)) return;
            delete places[JSON.stringify(slot)];
            localStorage.setItem('stash-multiview-cursor', JSON.stringify(places));
        } catch { /* nothing kept, or no storage */ }
    }

    async function playThisList() {
        const picked = selectedSceneIds();
        // Open the tab now, while the click still allows it, and point it at
        // the player once the queue is written, so it opens on the new one.
        // Blocked, there's no tab, and no opening one after the waits
        // either: the note has a link to the player instead.
        const tab = window.open('', '_blank');
        let items, note, previous;
        try {
            if (picked.length) {
                items = picked.slice(0, MAX_QUEUE);
                note = picked.length > MAX_QUEUE
                    ? `Playing the first ${MAX_QUEUE} of ${picked.length} ticked scenes in Multiview.`
                    : `Playing ${picked.length} ticked scene${picked.length === 1 ? '' : 's'} in Multiview.`;
            } else {
                const slot = currentListSlot(await fetchUiConfig());
                items = Array.from({ length: listCount() }, () => ({ type: 'filter', filter: JSON.parse(JSON.stringify(slot)) }));
                note = `Playing this list in Multiview on ${items.length} moving tile${items.length === 1 ? '' : 's'}.`;
            }
            previous = await fetchConfigQueue();
            await writeConfigQueue(items);
            if (!picked.length) forgetListPlace(items[0]?.filter);
        } catch {
            tab?.close();
            alert('Stash did not answer, so the Multiview wall was not changed.');
            return;
        }
        reflectQueue(items);
        const url = PLAYER_URL + '?t=' + Date.now();
        if (tab) tab.location.href = url;
        const replaced = previous.length && JSON.stringify(previous) !== JSON.stringify(items) ? previous : null;
        showWallToast(replaced
            ? `${note} They replaced the ${previous.length} tile${previous.length === 1 ? '' : 's'} on the wall before.`
            : note, { previous: replaced, written: items, openUrl: tab ? null : url });
    }

    let toastTimer = 0;
    // A note after Play this list or Clear the wall. `previous`: the queue
    // Undo puts back, but only over `written`, the queue the action wrote:
    // a queue changed since (in the player, or another tab) is left as it is. `openUrl`: the browser blocked the
    // player's tab, so the note links to it and stays until closed.
    function showWallToast(text, { previous, written, openUrl }) {
        document.getElementById('mv-toast')?.remove();
        clearTimeout(toastTimer);
        const toast = document.createElement('div');
        toast.id = 'mv-toast';
        const msg = document.createElement('span');
        msg.textContent = openUrl ? text + ' The browser blocked the new tab.' : text;
        toast.appendChild(msg);
        if (openUrl) {
            const open = document.createElement('a');
            open.className = 'mv-toast-open';
            open.href = openUrl;
            open.target = '_blank';
            open.textContent = 'Open Multiview';
            open.addEventListener('click', () => open.remove());
            toast.appendChild(open);
        }
        if (previous) {
            const undo = document.createElement('button');
            undo.type = 'button';
            undo.className = 'mv-toast-undo';
            undo.textContent = 'Undo';
            undo.addEventListener('click', async () => {
                undo.disabled = true;
                const was = JSON.stringify(written);
                const done = await mutateConfigQueue(items => JSON.stringify(items) === was ? previous.slice() : null);
                msg.textContent = done === 'written' ? 'The wall is back as it was.'
                    : done === 'skipped' ? 'The wall has changed since, so Undo left it as it is.'
                    : 'Stash did not answer, so the wall was not put back.';
                undo.remove();
                clearTimeout(toastTimer);
                toastTimer = setTimeout(() => toast.remove(), 3000);
            });
            toast.appendChild(undo);
        }
        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'mv-toast-close';
        close.title = 'Close';
        close.innerHTML = '&times;';
        close.addEventListener('click', () => toast.remove());
        toast.appendChild(close);
        document.body.appendChild(toast);
        toastSizer?.observe(toast, { box: 'border-box' });
        placeToast(toast);
        if (!openUrl) toastTimer = setTimeout(() => toast.remove(), 10000);
    }

    // The note goes where it fits again whenever it or the launcher changes
    // size (the launcher's counts change with the queue Play this list
    // just wrote), and when the window does.
    const replaceToast = () => {
        const toast = document.getElementById('mv-toast');
        if (toast) placeToast(toast);
    };
    const toastSizer = typeof ResizeObserver === 'function' ? new ResizeObserver(replaceToast) : null;
    window.addEventListener('resize', replaceToast);

    // Bottom right, by the queue launcher: to its left when both fit on
    // the line, else above it. Clear of the list's toolbar either way.
    function placeToast(toast) {
        toast.style.right = toast.style.bottom = '';   // the corner, from the stylesheet
        // Fixed, so it has no offsetParent: hidden (Refract hides it) shows as no size.
        const r = document.getElementById('mv-launcher')?.getBoundingClientRect();
        if (!r || !r.width) return;
        const gap = 10;
        if (r.left - gap - toast.offsetWidth >= 16) {
            toast.style.right = (window.innerWidth - r.left + gap) + 'px';
            toast.style.bottom = (window.innerHeight - r.bottom) + 'px';
        } else {
            toast.style.bottom = (window.innerHeight - r.top + gap) + 'px';
        }
    }

    // ?"??"? SVG icon ?"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"?

    const GRID_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2.5" width="10" height="12" rx="2.25"></rect><rect x="14.5" y="2.5" width="7" height="7" rx="2"></rect><rect x="14.5" y="11.5" width="7" height="10" rx="2"></rect><rect x="2.5" y="16.5" width="10" height="5" rx="2"></rect></svg>`;

    // The same mark, its tall tile a play triangle: Play this list.
    const PLAY_LIST_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="2.5" width="10" height="12" rx="2.25"></rect><rect x="14.5" y="2.5" width="7" height="7" rx="2"></rect><path d="M15.25 12.75v8l6.25-4z" fill="currentColor"></path><rect x="2.5" y="16.5" width="10" height="5" rx="2"></rect></svg>`;

    const PLUS_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 12H18M12 6V18"/></svg>`;

    const CHECK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12L10 17L19 8"/></svg>`;


    // ?"??"? Init & navigation ?"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"??"?

    let injectDebounce = null;
    const observer = new MutationObserver(() => {
        clearTimeout(injectDebounce);
        injectDebounce = setTimeout(() => {
            injectCardButtons();
            injectImageCardButtons();
            injectPickingModeToggle();
            injectPlayListBtn();
            injectFilterBtn();
            injectScenePageButton();
            injectImagePageButton();
        }, 50);
    });
    observer.observe(document.body, { childList: true, subtree: true });

    function onNavigate() {
        setTimeout(() => {
            applyPickingMode();
            injectPickingModeToggle();
            injectPlayListBtn();
            injectCardButtons();
            injectImageCardButtons();
            injectScenePageButton();
            injectImagePageButton();
            injectFilterBtn();
            updateAllButtons();
            updateLauncher();
        }, 400);
    }

    // Cross-tab: another tab changed the local cache (e.g. the player
    // removed a tile) — refresh the buttons immediately.
    window.addEventListener('storage', e => {
        if (e.key === STORAGE_KEY) {
            updateAllButtons();
            updateLauncher();
            const filterBtn = document.getElementById('mv-filter-add-btn');
            if (filterBtn) updateFilterBtn(filterBtn);
            announce();
        }
    });

    // Cross-CLIENT: the queue can change from binge web, binge-iOS, the
    // player, or multiview-ios. Poll config while the tab is visible, and
    // re-sync the moment it becomes visible, so the buttons never show a
    // stale queue. (storage events only fire same-origin across tabs.)
    setInterval(() => {
        if (document.visibilityState === 'visible') syncFromConfig();
    }, 5000);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') syncFromConfig();
    });

    if (typeof PluginApi !== 'undefined' && PluginApi?.Event?.addEventListener) {
        PluginApi.Event.addEventListener('stash:location', onNavigate);
    }

    // ── For themes and other plugins ─────────────────────────────────
    // Refract's Multiview tray uses these in place of clicking the hidden
    // buttons. Every call goes through the same read-modify-write paths as
    // the plugin's own buttons. The ones that change the wall return a
    // promise of 'written', 'skipped' or 'failed'. With `multiview:change`
    // (see announce) no caller has to poll.
    window.multiView = {
        version: 1,
        getQueue: () => getQueue(),
        getPicking: () => getPickingMode(),
        setPicking: on => { if (getPickingMode() !== !!on) togglePickingMode(); },
        toggleScene: id => toggleScene(id),
        removeAt: index => removeAt(index),
        addFilterSlot: () => addFilterSlot(),
        canAddFilter: () => isFilterAddBtnAllowedHere() && !!parseCurrentFilter(),
        clear: () => clearWall(),
        open: () => openWall(),
    };

    // Seed the local cache from the authoritative config on load, then
    // render.
    syncFromConfig();
    onNavigate();
})();

