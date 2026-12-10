# Chaos Painter: Scenarios

> **Every change waits in line. Anyone can be stopped. Nobody finishes it.**
>
> Everyone paints one shared poster. Every command waits in a queue before it lands, and anyone's command can be shot down.

## Rules at a glance

| Item | Value |
|---|---|
| Poster | Starts with 6 cells. Overwriting a filled cell splits it in two (up to 3 levels) |
| Command delay | 8 s (each Painter shield layer adds +4 s to overwrites, max 2 layers) |
| Destroyer cooldown | 12 s |
| Role shuffle | Every 3 minutes (on the clock: :00, :03, :06 …) |
| Glyph | 3 characters max |
| Palette | Red · Yellow · Cobalt blue · Hot pink · Green · Black · White |
| Pending commands per player | 3 max |
| Editions | **Frozen every hour, on the hour.** The poster at that moment is saved as Edition #N; pending commands stay as ⊠ marks, and a fresh 6-cell poster begins |

### Roles

| Role | What you can do |
|---|---|
| ✍️ **Maker** | Queue a tile: one of 12 motifs, a glyph (≤ 3 chars), or a photo |
| 🎨 **Painter** | Queue a decoration: Color · Pattern · Outline · Rotate · Frame · Duotone (photos only). Each decoration adds a shield layer |
| 💣 **Destroyer** | Shoot down someone else's queued command. 12 s reload after each shot |

---

## Scenario 1. A voter arrives alone (20:05)

Jimin, another builder, opens the link while voting.

1. No sign-up: straight in. `[Anonymous Auth]`
   > You are **Owl #31** · ✍️ **MAKER**
   > ● 4 painting now · 🔄 Role shuffle in 01:47 `[Presence]`
2. A poster made by earlier visitors is already there. The big top-left cell holds a hot-pink star with a two-layer shield. `[Postgres]`
   > `*survived 14m 03s · shielded ×2`
3. Jimin wants to cover that star. They pick the 👁 **eye** motif, type `HI`, choose red/yellow, and click the big cell. `[RPC enqueue]`
4. The command doesn't land right away. It rides the **queue belt** at the bottom. Because of the two shield layers it must wait **16 s**, not 8. Everyone online sees it. `[Queues → Broadcast]`
   > `[ ✍️ Owl #31 → ⓪ 👁 HI  ▓▓▓▓▓▓░░░░ 11s ]`
5. Five seconds later: 💥 **shot down.**
   > 💣 Raccoon #7 shot down your command (6s before landing)
   >
   > A ⊠ icon and a small red note stay on the cell: `*shot down by Raccoon #7 20:05` `[RPC destroy → pgmq.delete]`
6. The top bar shows the Destroyers' status: `💣 Raccoon #7 reloading (12s)`
7. Jimin queues it again. This time the only Destroyer is reloading. Sixteen seconds later the command lands. `[pg_cron → apply_due]`
   - The big cell **splits in two**: the pink star keeps one half, Jimin's red eye takes the other.
8. Jimin sends the link to a friend: "See how long my eyeball survives."

**→ Alone, a visitor gets the rules in 10 seconds and is fighting someone within 30.**

---

## Scenario 2. The Painter's defense (20:10)

1. Cat #12 is a 🎨 **Painter**. Otter #44's `R` tile keeps getting attacked.
2. Cat decorates the `R`, switching tools. Each decoration is its own 8-second command in the queue.
   - ▤ **Pattern**: red/white stripes behind it
   - ◎ **Outline**: one green concentric ring
   - The `R` now has shield ×2: any overwrite must survive **16 s** in the queue.
3. Makers queue attacks on the `R`, but 16 s gives Destroyers plenty of time to react. 💥 💥
4. Result: the `R` becomes **the loudest tile on the poster**, with pattern, rings and a heavy letter stacked like the reference posters.

**→ The prettier a tile, the easier it is to defend. Art is armor.**

---

## Scenario 3. The shuffle betrayal (20:12)

1. Top-bar countdown: **🔄 ROLE SHUFFLE IN 3… 2… 1…** `[pg_cron]`
2. Every screen flashes and roles change at once. `[Broadcast]`
   > Cat #12: 🎨 Painter → 💣 **Destroyer**
   > Owl #31: ✍️ Maker → 🎨 **Painter**
   > Raccoon #7: 💣 Destroyer → ✍️ **Maker**
3. Raccoon, who blocked every attack a moment ago, can't block anything now, and is tempted to **overwrite the cell they were guarding**.
4. Owl, shot down earlier, is now a Painter and shields their red eye.

**→ Every 3 minutes the alliances flip. Your enemy is now your bodyguard.**

---

## Scenario 4. Photo tiles (20:20)

1. Fox #58 is a ✍️ **Maker** and uploads a selfie from the venue. `[Storage]`
2. Twelve seconds later the bottom-right cell splits and the photo lands. In full color, it clashes with the poster.
3. Three minutes later Seal #19, now a Painter, applies **Duotone**: the photo turns cobalt blue and hot pink.
4. The photo melts into the graphic tiles, like the photos in the reference posters.

**→ A Maker brings the photo. A Painter turns it into art.**

---

## Scenario 5. Trying to hack the API (tech moment during the pitch)

1. The presenter opens a terminal. "I'm a Maker. Let me call the Destroyer action directly."
   ```
   POST /rest/v1/rpc/destroy { "p_command": 1042 }
   → "You are a MAKER. Only destroyers can destroy."
   ```
2. "Then I'll just delete from the table."
   ```
   DELETE /rest/v1/cells?key=eq.0
   → []   (nothing deleted)
   ```
   `[RLS + security definer RPC]`
3. "We didn't hide a button. **The database enforces the rules.**"

---

## Scenario 6. The 3-minute finalist pitch (20:55)

| Time | Scene |
|---|---|
| 0:00 | Show **Edition #1**, frozen at 21:00. "**47 people** painted this tonight. None of them finished it. Time just stopped." |
| 0:15 | Next to it: the empty 6 cells of **Edition #2**, which just began |
| 0:20 | Show a QR code. The audience fills Edition #2. "Join now." The online count climbs: 12 → 38 → 61. `[Presence]` |
| 0:40 | The queue belt fills up and 💥 shots go off. Someone in the audience yells "Who shot mine?!" |
| 1:30 | The room counts down "3, 2, 1" and 61 roles flip at once. `[pg_cron + Broadcast]` |
| 1:50 | Scenario 5, the API hack attempt (20 s) |
| 2:10 | **Replay**: 30-second fast-forward from the 6-cell poster to a mosaic of hundreds of tiles. `[Postgres events]` |
| 2:40 | Final stats |

```
📊 Tonight's Poster
1,284 commands · 391 shot down (30%) · 893 landed
Longest-lived tile: pink star (21 min)
Top Destroyer: Raccoon #7 (43 shots)
Most split cell: ⓪ (8 pieces)
```

Closing lines:
> "30% of the commands never reached the world."
> "If everyone can change the internet, who is responsible for what it becomes?"

---

## Where each Supabase feature shows up

| Feature | Scenario |
|---|---|
| Anonymous Auth | 1-1 open the link and you're in |
| Postgres (cells tree, events) | 1-2 existing poster, 1-7 cell split, 6 replay and stats |
| RPC + RLS | 1-3 queue a command, 5 the hack attempt is refused |
| Queues (pgmq) | 1-4 delayed command, 1-5 shot down = message deleted |
| Cron (pg_cron) | 1-7 command lands, 3 role shuffle, 6 hourly freeze |
| Realtime Broadcast | 1-4 shared queue, 1-5 shot-down alert, 3 shuffle |
| Realtime Presence | 1-1 online count, 6 the count after the QR |
| Realtime Authorization | Only signed-in players receive the private `poster` channel |
| Storage | 4 photo upload |
