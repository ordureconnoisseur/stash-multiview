# Multi-View Player

A Stash plugin that lets you put scenes and live search filters on a wall from any browse page and watch up to 16 at once in a minimal grid player. Moving tiles follow a search, a performer, a tag or a list and go on to the next matching scene when each one ends, and any tile can loop a range you pick out of its scene.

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

- Each scene card shows a **+** button — click to put that scene on the wall (turns orange with a ✓ when it is on)
- A **+** button appears next to Stash's filter icon: click it to add the **current search** as a moving tile
- On image pages, **image clips** get the **+** button too (see [Image Clips](#image-clips))

A floating launcher in the bottom-right shows what is on the wall and opens the player. It counts your picks and your moving tiles as separate badges; hover one to see what it counts.

The wall holds up to **16 tiles** (your picks and moving tiles together).

![Picking Mode](screenshot-picking.png)

### Moving Tiles

The scenes you add one by one are **your picks**: they stay on the wall until you take them off. A **moving tile** follows a search instead. When the player opens it picks a scene matching that search, and when the scene ends it goes on to another, so it keeps a stream from that search running next to your picks. Tiles from a search, from **Play this list**, from **+ Add** and from **More of** are all moving tiles.

A moving tile's label says what it follows, with the scene's title under it in smaller type:

| Label | Follows |
|---|---|
| The performer's name, **Tag: Outdoor**, or **Studio:** and the studio's name | A search for a performer, tag or studio (from **+** in Picking Mode, **More of** or **+ Add**) |
| **Search: beach** | A search by text |
| **Rating over 4 stars** | A filter from a list in Stash, in words |
| **Any scene** | **+ Add** with nothing picked to follow |
| **Tag: Outdoor, newest first, 21 of 140** | **Play this list**: the list, its sort, and where this tile's scene is in it |

**, unplayed** ends the label when the tile plays only scenes you haven't played. A search with more in it shows its first two parts, as in **Tag: Outdoor · Search: beach**, then a count of the rest (**+2**). Performer, tag and studio names are fetched together in one request and remembered in your browser.

A list remembers its place in your browser: open the wall again and its tiles go on from there. Sent again with **Play this list**, it starts from the page you sent it from.

If what a tile follows finds nothing, or every match is already on another tile, the tile stays, dark, and says so, with **More of** and **Remove**. **More of** opens a search for performers, tags and studios, as in the Add panel: pick one and the tile follows it instead, with **Undo**. When Stash did not answer, the tile has **Try again** as well.

To add a moving tile from a search: enable Picking Mode, apply your search in Stash, then click the **+** next to the filter icon in the toolbar. The button is only visible while Picking Mode is active.

### Play This List

On the scenes list, and on the Scenes tab of a performer, studio, tag or group, a **Multiview** button (the Multiview mark with a play triangle for one of its tiles, and its name; on a phone, the mark alone) sits right after the Picking Mode toggle. Its tooltip says what it will do: **Play this list in Multiview (replaces the tiles on the wall)**, or **Play 3 ticked scenes in Multiview (replaces the tiles on the wall)** when scenes are ticked. It opens the player on what you are looking at, with or without Picking Mode:

- **Scenes ticked** with Stash's checkboxes go on the wall as your picks, up to 16. The button shows how many.
- **Nothing ticked**: the wall gets as many moving tiles as the Add panel's count, playing this list in its own order (your search, filters and sort, even a random sort), starting with the first scene on the page you are on. Each tile that moves on takes the next scene down the list, and at the end it goes round to the top. Their label is the list's name and sort, as in **List: Outdoor, newest first**.

It **replaces** the tiles on the wall. A note at the bottom right, next to the launcher, says how many tiles it replaced, with **Undo** to put them back. Undo leaves the wall alone if it has changed since (a tile removed in the player, say). If the browser blocks the player's new tab, the note has an **Open Multiview** link instead.

### Adding Tiles

In the player, **+ Add** in the top bar opens the Add panel. On an empty wall the panel is in the middle of the screen instead.

- **Follow**: one search box for performers, tags and studios. Type a few letters and pick one from the list, which says whether each is a performer, tag or studio and how many scenes it has. You can pick one of each, say a performer and a tag, for that performer's scenes with the tag. The **×** on a chosen one takes it off. Pick nothing and the tiles play any scene.
- **Unplayed only**: only scenes with a play count of 0.
- **Tiles**: how many to add, with **−** and **+**. The panel says how many tiles the wall has (**9 of 16**) and how many more fit.
- **Add 4 tiles** puts that many new moving tiles at the end of the wall. On an empty wall it says **Play 4 tiles**. When the wall is full it says so instead.
- **Replace 3 following tiles** makes every moving tile follow what you picked, each in its own place. Your picks and image clips stay as they are. Point at the button to see which tiles it changes. It is greyed out while no tile follows anything. If there are fewer new scenes than moving tiles, the rest keep what they follow and the note says how many changed.
- **Clear the wall** takes every tile off, with **Undo**.

The panel remembers the count and what you picked. If nothing matches (say every unplayed scene is already on the wall), it stays open and says so.

The new tiles are moving tiles. Each is labelled with what it follows, or **Any scene** (with **unplayed** when Unplayed only is on), and goes on to a fresh scene of the same kind when the current one ends, with no repeats. **Undo** in the note at the bottom takes added tiles off again, or puts replaced ones back as they were.

### Scene Detail Page

On an individual scene's page, a grid icon button appears in the scene toolbar. Click it to put that scene on the wall or take it off — it turns orange while it is on.

### Image Clips

Clips that Stash keeps as images (animated GIFs, and short videos in image galleries) can go on the wall next to your picks. With Picking Mode on, clip cards on the images list, in a gallery or on a performer's images tab get the same **+** button, and a clip's own page gets the grid button in its toolbar. Still images don't get a button: there is nothing to play.

In the player a clip loops on its own, muted, with no seekbar. Its **O** button adds to the image's O counter, and **✕** takes it off the wall. Clips never add plays or watch time. They count toward the 16 tiles like scenes do.

### Launching the Player

Once you have tiles on the wall, the floating launcher in the bottom-right counts your picks and your moving tiles. Click the grid icon to open the player in a new tab, or **✕** to clear the wall; a note then offers **Undo** for a few seconds. Turn picking mode off with its toolbar button.

The wall is shared across tabs — changes on one tab are immediately reflected in another.

![Player](screenshot-player.png)

### Player Controls

| Control | Action |
|---|---|
| Play button (middle of a tile) | Play / pause that scene |
| Middle-click a tile | Mute / unmute that scene |
| Drag a tile onto another | Swap the two (see [Rearranging Tiles](#rearranging-tiles)) |
| Scroll wheel over a tile | Skip by the seek step, 5 seconds by default (enable **Scroll-Wheel Seek** in Settings first) |
| Seekbar (bottom of tile) | Scrub to any position (see [Seeking](#seeking)) |
| Volume button | Open the tile's volume slider |
| Mute All (top bar) | Mute / unmute all scenes simultaneously |
| **⏮** button | Back to the start of the scene. On a moving tile, in the first 3 seconds (so also when pressed twice), back to the scene it showed before, as in a music player |
| **⏭** button | On a moving tile: go on to the next scene. Greyed on your picks, which stay on their scene |
| **O** button | Increment the scene's O counter |
| Loop button | Set the loop start, then the loop end, then clear (see [A/B Loops](#ab-loops)) |
| **⋯** button | Tile menu: Keep this scene, Rotate, Flip, More of and Remove tile (see [Tile Menu](#tile-menu)) |
| **O All** (top bar) | Add an O to every scene on the wall (see [Undo](#undo)) |
| **✕** button | Take the tile off the wall |
| Pause All (top bar) | Play / pause all scenes simultaneously |
| Focus button (top bar) | Toggle Focus Mode (justified layout, hidden UI) |
| **Next all** button (top bar) | Move every moving tile on to its next scene at once (see [Next all](#next-all)) |
| **Auto** button (top bar) | Off, 30s, 1m, 2m or 5m (see [Auto](#auto)). Always shows the setting: `Auto off`, `Auto 1m` |
| **+ Add** (top bar) | Add tiles that follow a performer, tag or studio, or make the moving tiles follow one (see [Adding Tiles](#adding-tiles)) |
| Settings (top bar) | Quality and display preferences |
| **Undo** (note at the bottom) | Undo the last ✕, swap, Add, Replace, Next all or O All (see [Undo](#undo)) |
| `F` key | Toggle Focus Mode |
| `A` / `B` keys | Mark the loop start / end on the tile under the cursor |
| `L` key | Clear the loop on the tile under the cursor |
| `←` / `→` keys | Step the tile under the cursor back / forward |
| `R` key | Rotate the tile under the cursor |

The tile with active audio is highlighted with an orange outline.

### On a Phone

On a touch screen each tile shows its label, and a tap brings up the rest of its controls; tap again to use one. They fade after 3 seconds, or tap the picture to put them away. A tile narrower than 200 pixels keeps only **⋯** and the volume button in its row; its **O** and loop are at the top of its menu, and **Remove tile** is at the foot of every tile's menu.

On a phone the top bar keeps **+ Add**, **Auto** and **⋯**. **⋯** holds the rest: Pause all, Mute all, Next all, O all, Focus, Full screen (where the browser allows it), Settings and **Clear the wall**, which takes every tile off with **Undo** for a few seconds. Menus open from the bottom of the screen.

To rearrange tiles, press and hold one until it lifts, then drag it onto another.

### Focus Mode

Click the **focus button** in the top bar (or press **F**) to toggle Focus Mode. Focus mode is designed for lean-back watching — all chrome disappears and every pixel goes to video.

- The top bar fades out; hover over it to reveal controls (on a touch screen, tap a tile)
- Seek bars are hidden
- Videos tile edge-to-edge using a **justified layout**: each tile is sized proportionally to its native aspect ratio (16:9 or 9:16) so no space is wasted and cropping is minimised

![Focus Mode](screenshot-focus.png)

Press **F** (or click the focus button) again to return to the normal grid.

### Seeking

Bring the pointer near the bottom of a tile and its seekbar grows into a proper target, the controls row lifts out of the way, and a readout above the bar shows the time you are pointing at against the scene length. Clicking the bar jumps there, exactly as before.

For anything finer, hold the **fine modifier** (**Shift** by default):

- **Shift while dragging the bar** scales your movement down to a fifth, so a seekbar that was worth about six seconds per pixel becomes worth about one. Press or release Shift mid-drag and it picks up from wherever you are rather than jumping.
- **Shift+click** on the bar starts refining from the *current* position instead of jumping to the pointer, so you can inch a loop point in without losing your place.
- **Shift+←/→** and **Shift+scroll** use the fine step instead of the normal one.

Both steps are set in **Settings → Seeking**, along with which modifier keys do what.

The arrow keys step the tile under the cursor and work **while paused**, which is the easy way to line up a loop: pause, walk the playhead onto the frame you want, then press `A` or `B`.

Every step with the keys or the scroll wheel shows the time it lands on above the bar for a moment, wherever the pointer is. Once **A** is marked it also shows how far past A you are, as `(A + 0:31)`, which is how long the loop will be if you press `B` there.

Hold the **all-tiles modifier** (**Alt** by default) with the arrow keys or the scroll wheel to move *every* tile by the same amount at once.

> Every tile playing a **transcoded** stream has to re-request it from Stash to move its playhead, so a grid-wide seek asks your server for up to 16 fresh encodes. Repeated presses are collapsed into one seek per tile and the requests are spread out, but stepping around a transcoded grid is never going to feel instant. **Direct Play** makes all of it immediate wherever your files play natively.
>
> **Ctrl** can be picked as either modifier but is neither default, because Ctrl+scroll is the browser's own zoom gesture.

### A/B Loops

Any tile can replay a chosen range of its scene instead of the whole thing. Give each tile its own range and the grid becomes a wall of hand-picked clips, every one looping independently.

Set a range in either of two ways:

- **Loop button** in the tile controls. First click marks the start (**A**) at the current position, second click marks the end (**B**), third click clears the loop.
- **`A` and `B` keys** with the cursor over a tile. `L` clears it. All three are rebindable in Settings.

Once a range is set:

- The tile's seekbar re-centres on the loop: the looped stretch is drawn in the accent colour with a **draggable mark at each end** so you can nudge the range while it plays, the brighter part of it shows how far through the loop you are, and everything outside the range dims out of the way
- The range is shown as `0:41 - 1:12` next to the tile controls
- The tile restarts from **A** every time it reaches **B**, forever, independent of every other tile
- Only marking **A** loops from there to the end of the scene, so you can set a start and refine the end later

Loops are saved per scene in your browser and come back when you reopen the player, so a wall you set up once can be reopened as-is. A looping scene always reopens at **A** rather than at a saved resume position. **Settings → Saved A/B Loops** shows how many scenes have one and can clear them all at once.

A loop is for staying, so setting one on a moving tile keeps its scene first, as **Keep this scene** does, with the note "Kept this scene for its loop." **Undo** there clears the loop and lets the tile move on again.

> Looping a **transcoded** stream normally reuses what the browser has already buffered, which costs nothing. If the stream can't seek backwards, the tile has to re-request the transcode at **A** on every pass, and that is rate-limited to avoid hammering your server: a very short loop may overshoot its end slightly. Enabling **Direct Play** in Settings avoids this entirely where your files play natively.

### Rearranging Tiles

Drag a tile onto another one and the two swap places (on a touch screen, press and hold a tile until it lifts first). The tile you drag dims and the one it will swap with gets an outline; let go to swap, or press Esc to cancel. Both keep playing where they were. **Undo** in the note at the bottom swaps them back.

The new order is saved, so it is the order you get the next time you open the player, and the order other devices see. In Focus Mode the tiles are laid out again in the new order.

### Tile Menu

The **⋯** button on each tile opens its menu, for the things you do less often. From the top:

- The scene's title, which opens it in Stash, and on a moving tile what it follows.
- On a tile too narrow for its row: its **O** and its loop.
- **Keep this scene** (moving tiles only): the tile stops moving on and stays on the scene it shows, as one of your picks. **Undo** in the note at the bottom lets it move on again.
- **Rotate** and **Flip** (see below).
- **More of** lists the scene's performers, studio, groups and tags. Tap a name and this tile follows it: it plays on, and when the scene ends it goes on through that name's scenes. On an image clip, one of their scenes takes the clip's place at once. The **+** at the end of a row adds a new tile after this one that follows the name instead, and is greyed when the wall is full (16). Either is saved with the wall, and **Undo** in the note at the bottom puts it back.
- **Remove tile** at the foot.

### Next all

The **Next all** button in the top bar (⏭ over three dots) moves every moving tile on to its next scene at once, with no repeats. Your picks and image clips stay. It is greyed out when no tile on the wall moves on; press it anyway and it says why. You can bind it to a key in Settings. **Undo** in the note at the bottom puts the old scenes back on the tiles that haven't moved on since.

### Rotate and Flip

For a clip filmed sideways or mirrored, a tile's menu (**⋯**) has **Rotate**, which turns its picture 90° clockwise per click, and **Flip**, which mirrors it left to right. The menu stays open, so you can click Rotate again. `R` rotates the tile under the cursor. Rotate and Flip light up while a tile is turned or flipped; rotate it back round, or flip it again, to undo.

A tile turned on its side counts as the shape you see: a landscape scene turned upright is a portrait tile when the grid picks its layout, and in Focus Mode too. Turns are saved per scene (and per clip) in your browser, so a sideways video comes back the right way up next time.

### Auto

Moving tiles go on by themselves when their scene ends. With **Auto** they also go on after 30s, 1m, 2m or 5m of play, so one long scene doesn't hold a tile for an hour. Set it with the **Auto** button in the top bar, which always shows the setting (`Auto off`, `Auto 1m`; on a phone, a clock and `off` or `1m`), or in **Settings → Auto**. Each tile's turn is a little shorter or longer than the setting, so the tiles don't all change at once. Only play time counts: a paused tile waits, and so does every tile after **Pause All**. Your picks and image clips stay where they are.

A thin white line along the top of each moving tile fills up as its turn runs out, and the **⏭** button's tooltip says how long is left. A few seconds before the end, the next scene is picked and loaded out of sight, so the tile cuts straight to a picture instead of a spinner.

### Undo

After you take a tile off with **✕**, swap two by dragging, **Add** or **Replace** tiles, press **Next all** or **O All**, a note at the bottom says what happened, with **Undo**, for about 6 seconds. Pointing at the note keeps it there. Only the latest of these can be undone: a new one takes the note's place.

- **✕**: the same scene comes back in its place.
- **Swap**: the two tiles change back.
- **Add**: the added tiles come off again.
- **Replace**: the tiles follow what they followed before, with the scenes they were playing.
- **Next all**: the tiles that haven't moved on since go back to their old scenes.
- **O All**: the note says how many scenes got an O, and Undo takes exactly those Os off again, leaving any others the scenes have. If one was already taken off in Stash, the note says so and takes no other in its place.

The wall is shared with your other tabs and devices, so Undo only changes it while it is still as the action left it. If something else has changed it since, the note says so and leaves it alone.

### Play Counts

Scenes you watch on the wall count like they do in Stash's own player: the first play adds a play, and the time each tile spends playing is added to the scene's watch time. Turn off **Settings → Count Plays** to keep the wall out of play counts and history. It never writes a resume point to Stash either way. O counts are separate and always go through.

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
| Seek back (hovered) | `←` | Hold the fine modifier for the fine step, the all-tiles modifier to move every tile |
| Seek forward (hovered) | `→` | As above |
| Rotate (hovered) | `R` | Turns the picture 90° clockwise |
| Flip (hovered) | _unbound_ | Mirrors the picture left to right |
| Toggle Focus Mode | `F` | |
| Toggle Full Screen | _unbound_ | |
| Open the Add panel | _unbound_ | |
| Next all | _unbound_ | Moves every moving tile on at once |

The grid-wide **Mute All**, **Pause All**, and **O All** actions live as buttons in the top bar.

## For theme and plugin authors

On Stash's pages, multiView offers `window.multiView`, so a theme can show the wall in its own way without clicking hidden buttons:

| Call | Does |
|---|---|
| `getQueue()` | The wall as stored: scene id strings and filter objects |
| `getPicking()`, `setPicking(on)` | Read or set picking mode |
| `toggleScene(id)` | Puts a scene on the wall, or takes it off |
| `removeAt(index)` | Removes the item seen at `index`, matched by value, so a change from another device in between never removes a different one |
| `canAddFilter()`, `addFilterSlot()` | Whether this page's list can become a moving tile, and adds it |
| `clear()` | Clears the wall, with the same Undo note as the launcher's **✕** |
| `open()` | Opens the player in a new tab |

The calls that change the wall return a promise of `'written'`, `'skipped'` or `'failed'`. A `multiview:change` event on `window` follows every change to the wall or to picking mode, with `{ queue, picking }` in its `detail`.

## Support

Free, and staying that way. If it has earned a place in your setup and you feel like
chipping in, there is [GitHub Sponsors](https://github.com/sponsors/ordureconnoisseur)
and [Ko-fi](https://ko-fi.com/ordureconnoisseur).

Current goal: an Apple Developer Program membership (99 USD/year). That is the one
thing standing between the iOS ports of binge and multiview and a build that lasts
longer than seven days on someone else's phone.

