# Multi-View Player

A Stash plugin that lets you queue scenes and live search filters from any browse page and watch up to 16 simultaneously in a minimal grid player. Filter slots automatically cycle through matching scenes when each one ends, and any cell can loop a range you pick out of its scene.

## Requirements

- [Stash](https://stashapp.cc) v0.27+

## Installation

### Option 1 — Automatic (recommended)

1. In Stash go to **Settings → Plugins → Add Source** and enter:
   ```
   https://ordureconnoisseur.github.io/plugins/main/index.yml
   ```
2. Find **Multi-View Player** in the plugin browser and click **Install**

### Option 2 — Manual

1. Download this repository (Code → Download ZIP) and extract it
2. Place the `multiView` folder inside a category subfolder of your Stash plugins directory:
   - **Linux/Mac:** `~/.stash/plugins/Utilities/multiView/`
   - **Windows:** `%USERPROFILE%\.stash\plugins\Utilities\multiView\`

   > The plugin must be **two levels deep** inside the plugins directory — `plugins/Category/Plugin/`. Placing it directly under `plugins/` will cause it not to appear in Stash.

3. In Stash, go to **Settings → Plugins** and click **Reload Plugins**
4. Enable **Multi-View Player**

## Usage

### Picking Mode

On any scene browse page, click the grid icon button in the toolbar (next to the view mode buttons, before the zoom slider) to enable **Picking Mode**. While active:

- Each scene card shows a **+** button — click to queue that scene (turns orange with a ✓ when queued)
- A **+** button appears next to Stash's filter icon — click to add the **current search** as a filter slot
- On image pages, **image clips** get the **+** button too (see [Image Clips](#image-clips))

A floating launcher in the bottom-right shows your queue and opens the player. It displays scene count and filter slot count as separate badges.

You can queue up to **16 items** (scenes and filter slots combined).

![Picking Mode](screenshot-picking.png)

### Filter Slots

A filter slot captures your current search query rather than a specific scene. When the player opens, each filter slot picks a random scene matching that search. When the scene ends, the slot automatically fetches and plays another — giving you an endless rotating stream from that search running alongside your pinned scenes. Filter slot cells are labelled **Filter:** in the player.

To add a filter slot: enable Picking Mode, apply your search in Stash, then click the **+** next to the filter icon in the toolbar. The button is only visible while Picking Mode is active.

### Play This List

On the scenes list, and on the Scenes tab of a performer, studio, tag or group, a **Play this list** button (three tiles and a play triangle) sits right after the Picking Mode toggle. It opens the player on what you are looking at, with or without Picking Mode:

- **Scenes ticked** with Stash's checkboxes play as they are, up to 16. The button shows how many.
- **Nothing ticked**: the wall gets as many cells as Roulette's count, playing this list in its own order (your search, filters and sort, even a random sort), starting with the first scene on the page you are on. Each cell that moves on takes the next scene down the list, and at the end it goes round to the top. These cells are labelled **List:** in the player.

It **replaces** the queue. A note at the bottom of the page says how many items it replaced, with **Undo** to put them back. Undo leaves the queue alone if it has changed since (a cell removed in the player, say). If the browser blocks the player's new tab, the note has an **Open Multiview** link instead.

### Roulette Mode

In the player, click the **dice button** in the top bar (left of Settings) to open the roulette menu. Use the slider to choose how many random scenes to load, then click **Roll**.

- **Performer** and **Tag**: type to search, as in Stash's own pickers, and pick one to roll only their scenes. Pick both for a performer's scenes with that tag. Leave them empty for any scene; the **×** on a chosen one clears it.
- **Unplayed only**: only scenes with a play count of 0.
- **Replace** swaps out every cell that moves on (filter, roulette and list cells) for the roll. Pinned scenes and image clips stay, so the slider goes up to the room they leave.
- **Add** keeps the wall and adds the roll, up to 16 cells.

The menu remembers the count, the performer, the tag, Unplayed only and Replace or Add. If nothing matches (say every unplayed scene is already on the wall), it stays open and says so.

Roulette cells behave like filter slots: each cell shows a **Random:** label (**Filter:** when you picked a performer or tag) and automatically advances to a fresh scene of the same kind when the current one ends, with no repeats.

### Scene Detail Page

On an individual scene's page, a grid icon button appears in the scene toolbar. Click it to toggle that scene in or out of your queue — it turns orange when queued.

### Image Clips

Clips that Stash keeps as images (animated GIFs, and short videos in image galleries) can go on the wall next to your scenes. With Picking Mode on, clip cards on the images list, in a gallery or on a performer's images tab get the same **+** button, and a clip's own page gets the grid button in its toolbar. Still images don't get a button: there is nothing to play.

In the player a clip loops on its own, muted, with no seekbar. Its **O** button adds to the image's O counter, and **✕** takes it off the wall. Clips never add plays or watch time. They count toward the 16 items like scenes do.

### Launching the Player

Once you have items queued, the floating launcher in the bottom-right shows your scene count and filter slot count. Click the grid icon to open the player in a new tab, or **✕** to clear the queue.

The queue is shared across tabs — changes on one tab are immediately reflected in another.

![Player](screenshot-player.png)

### Player Controls

| Control | Action |
|---|---|
| Play button (middle of a cell) | Play / pause that scene |
| Middle-click a cell | Mute / unmute that scene |
| Drag a cell onto another | Swap the two (see [Rearranging Cells](#rearranging-cells)) |
| Scroll wheel over a cell | Skip by the seek step, 5 seconds by default (enable **Scroll-Wheel Seek** in Settings first) |
| Seekbar (bottom of cell) | Scrub to any position (see [Seeking](#seeking)) |
| Volume button | Open per-cell volume slider |
| Mute All (top bar) | Mute / unmute all scenes simultaneously |
| **⏮** button | Restart the current scene from the beginning |
| **⏭** button | For filter/random cells: load the next scene; for pinned scenes: restart |
| **O** button | Increment the scene's O counter |
| Loop button | Set the loop start, then the loop end, then clear (see [A/B Loops](#ab-loops)) |
| **⋯** button | Cell menu: Rotate, Flip and More of (see [Cell Menu](#cell-menu)) |
| **O All** (top bar) | Increment O counter on all scenes |
| **✕** button | Remove scene from the grid |
| Pause All (top bar) | Play / pause all scenes simultaneously |
| Focus button (top bar) | Toggle Focus Mode (justified layout, hidden UI) |
| Shuffle button (top bar) | Move every filter, roulette and list cell on to a new scene at once |
| Dice button (top bar) | Open roulette: roll N random scenes, of a performer or tag if you like |
| Settings (top bar) | Quality and display preferences |
| `F` key | Toggle Focus Mode |
| `A` / `B` keys | Mark the loop start / end on the cell under the cursor |
| `L` key | Clear the loop on the cell under the cursor |
| `←` / `→` keys | Step the cell under the cursor back / forward |
| `R` key | Rotate the cell under the cursor |

The cell with active audio is highlighted with an orange outline.

### Focus Mode

Click the **focus button** in the top bar (or press **F**) to toggle Focus Mode. Focus mode is designed for lean-back watching — all chrome disappears and every pixel goes to video.

- The top bar fades out; hover over it to reveal controls
- Seek bars are hidden
- Videos tile edge-to-edge using a **justified layout** — each cell is sized proportionally to its native aspect ratio (16:9 or 9:16) so no space is wasted and cropping is minimised

![Focus Mode](screenshot-focus.png)

Press **F** (or click the focus button) again to return to the normal grid.

### Seeking

Bring the pointer near the bottom of a cell and its seekbar grows into a proper target, the controls row lifts out of the way, and a readout above the bar shows the time you are pointing at against the scene length. Clicking the bar jumps there, exactly as before.

For anything finer, hold the **fine modifier** (**Shift** by default):

- **Shift while dragging the bar** scales your movement down to a fifth, so a cell that was worth about six seconds per pixel becomes worth about one. Press or release Shift mid-drag and it picks up from wherever you are rather than jumping.
- **Shift+click** on the bar starts refining from the *current* position instead of jumping to the pointer, so you can inch a loop point in without losing your place.
- **Shift+←/→** and **Shift+scroll** use the fine step instead of the normal one.

Both steps are set in **Settings → Seeking**, along with which modifier keys do what.

The arrow keys step the cell under the cursor and work **while paused**, which is the easy way to line up a loop: pause, walk the playhead onto the frame you want, then press `A` or `B`.

Every step with the keys or the scroll wheel shows the time it lands on above the bar for a moment, wherever the pointer is. Once **A** is marked it also shows how far past A you are, as `(A + 0:31)`, which is how long the loop will be if you press `B` there.

Hold the **all-cells modifier** (**Alt** by default) with the arrow keys or the scroll wheel to move *every* cell by the same amount at once.

> Every cell playing a **transcoded** stream has to re-request it from Stash to move its playhead, so a grid-wide seek asks your server for up to 16 fresh encodes. Repeated presses are collapsed into one seek per cell and the requests are spread out, but stepping around a transcoded grid is never going to feel instant. **Direct Play** makes all of it immediate wherever your files play natively.
>
> **Ctrl** can be picked as either modifier but is neither default, because Ctrl+scroll is the browser's own zoom gesture.

### A/B Loops

Any cell can replay a chosen range of its scene instead of the whole thing. Give each cell its own range and the grid becomes a wall of hand-picked clips, every one looping independently.

Set a range in either of two ways:

- **Loop button** in the cell controls. First click marks the start (**A**) at the current position, second click marks the end (**B**), third click clears the loop.
- **`A` and `B` keys** with the cursor over a cell. `L` clears it. All three are rebindable in Settings.

Once a range is set:

- The cell's seekbar re-centres on the loop: the looped stretch is drawn in the accent colour with a **draggable mark at each end** so you can nudge the range while it plays, the brighter part of it shows how far through the loop you are, and everything outside the range dims out of the way
- The range is shown as `0:41 - 1:12` next to the cell controls
- The cell restarts from **A** every time it reaches **B**, forever, independent of every other cell
- Only marking **A** loops from there to the end of the scene, so you can set a start and refine the end later

Loops are saved per scene in your browser and come back when you reopen the player, so a wall you set up once can be reopened as-is. A looping scene always reopens at **A** rather than at a saved resume position. **Settings → Saved A/B Loops** shows how many scenes have one and can clear them all at once.

Filter and roulette cells don't take a loop: their scene changes as they advance, so a saved range would apply to the wrong video.

> Looping a **transcoded** stream normally reuses what the browser has already buffered, which costs nothing. If the stream can't seek backwards, the cell has to re-request the transcode at **A** on every pass, and that is rate-limited to avoid hammering your server: a very short loop may overshoot its end slightly. Enabling **Direct Play** in Settings avoids this entirely where your files play natively.

### Rearranging Cells

Drag a cell onto another one and the two swap places. The cell you drag dims and the one it will swap with gets an outline; let go to swap, or press Esc to cancel. Both keep playing where they were.

The new order is saved to the queue, so it is the order you get the next time you open the player, and the order other devices see. In Focus Mode the tiles are laid out again in the new order.

### Cell Menu

The **⋯** button on each cell opens its menu, for the things you do less often.

- **Rotate** and **Flip** (see below).
- **More of** lists the scene's performers and tags. Pick one and a new cell goes up next to this one, playing their scenes and moving on through them like a filter slot. When the wall is full (16), the new cell takes this one's place. It is saved to the queue like any filter slot.

### Shuffle

The **Shuffle** button in the top bar moves every filter, roulette and list cell on to a new scene at once, with no repeats. Pinned scenes and image clips stay. It is greyed out when nothing on the wall moves on. You can bind it to a key in Settings.

### Rotate and Flip

For a clip filmed sideways or mirrored, a cell's menu (**⋯**) has **Rotate**, which turns its picture 90° clockwise per click, and **Flip**, which mirrors it left to right. The menu stays open, so you can click Rotate again. `R` rotates the cell under the cursor. Rotate and Flip light up while a cell is turned or flipped; rotate it back round, or flip it again, to undo.

A cell turned on its side counts as the shape you see: a landscape scene turned upright is a portrait cell when the grid picks its layout, and in Focus Mode it gets a portrait tile. Turns are saved per scene (and per clip) in your browser, so a sideways video comes back the right way up next time.

### Auto Next

Filter, roulette and list cells move on by themselves when their scene ends. Set **Settings → Auto Next** to 30s, 1m, 2m or 5m and they also move on after that much play, so one long scene doesn't hold a cell for an hour. Each cell's turn is a little shorter or longer than the setting, so the cells don't all change at once. Only play time counts: a paused cell waits, and so does every cell after **Pause All**. Pinned scenes and image clips stay where they are.

A thin line along the top of each moving cell fills up as its turn runs out, and the **⏭** button's tooltip says how long is left. A few seconds before the end, the next scene is picked and loaded out of sight, so the cell cuts straight to a picture instead of a spinner.

### Play Counts

Scenes you watch on the wall count like they do in Stash's own player: the first play adds a play, and the time each cell spends playing is added to the scene's watch time. Turn off **Settings → Count Plays** to keep the wall out of play counts and history. It never writes a resume point to Stash either way. O counts are separate and always go through.

### Shortcuts

Every shortcut is **rebindable to a keyboard key _or_ a mouse button**. Open **Settings**, expand the collapsible **Shortcuts** section, click the binding next to an action, then press the key or mouse button you want (middle, right, back, and forward buttons are supported). Backspace clears a binding, Esc cancels.

| Action | Default | Notes |
|---|---|---|
| Mute / Unmute (hovered) | Middle Click | Acts on the scene under the cursor |
| Play / Pause (hovered) | _unbound_ | Acts on the scene under the cursor |
| O counter (hovered) | _unbound_ | Acts on the scene under the cursor |
| Loop: set A (hovered) | `A` | Marks the loop start at the current position |
| Loop: set B (hovered) | `B` | Marks the loop end at the current position |
| Loop: clear (hovered) | `L` | Removes that scene's loop |
| Seek back (hovered) | `←` | Hold the fine modifier for the fine step, the all-cells modifier to move every cell |
| Seek forward (hovered) | `→` | As above |
| Rotate (hovered) | `R` | Turns the picture 90° clockwise |
| Flip (hovered) | _unbound_ | Mirrors the picture left to right |
| Toggle Focus Mode | `F` | |
| Toggle Full Screen | _unbound_ | |
| Open Roulette | _unbound_ | |
| Shuffle | _unbound_ | Moves every moving cell on at once |

The grid-wide **Mute All**, **Pause All**, and **O All** actions live as buttons in the top bar.

## Support

Free, and staying that way. If it has earned a place in your setup and you feel like
chipping in, there is [GitHub Sponsors](https://github.com/sponsors/ordureconnoisseur)
and [Ko-fi](https://ko-fi.com/ordureconnoisseur).

Current goal: an Apple Developer Program membership (99 USD/year). That is the one
thing standing between the iOS ports of binge and multiview and a build that lasts
longer than seven days on someone else's phone.

