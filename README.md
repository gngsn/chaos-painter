# Chaos Painter

**One shared poster. Every change waits in line. Anyone can be shot down. It freezes every hour, unfinished.**

Live: https://chaos-painter.vercel.app · Built at Supabase Builder Day Seoul (2026-12-10)

## How it plays

Open the link and you get a random role (it reshuffles every 3 minutes):

| Role | Power |
|---|---|
| ✍️ Maker | Queue a tile: 1 of 12 motifs, a glyph (≤ 3 chars), or a photo |
| 🎨 Painter | Queue a decoration: color, pattern, outline rings, rotate, frame, duotone. Each one adds a shield |
| 💣 Destroyer | Shoot down someone else's queued command. 12 s reload |

- Every command waits **8 s** in a public queue before it lands (+4 s per shield layer on the target).
- Overwriting a filled cell **splits** it: contested areas become dense mosaics.
- On the hour the poster **freezes** into an edition, and a fresh one begins.

Scenarios: [English](docs/en/SCENARIO.md) · [한국어](docs/ko/SCENARIO.md)

## Supabase inside

| Feature | Job in the game |
|---|---|
| Anonymous Auth | Instant entry, one identity per player |
| Postgres | Cell tree, players, command mirror, full event log, editions |
| Database functions (RPC) | `join_game`, `enqueue`, `destroy`: role, cooldown and size checks |
| RLS | Clients can only read; a Maker calling `destroy` or deleting rows is refused |
| Queues (pgmq) | The command queue itself: `pgmq.send(..., delay)`; a shot = `pgmq.delete` |
| Cron (pg_cron) | Every second: land due commands. Every 3 min: shuffle roles. Every hour: freeze an edition |
| Realtime Broadcast | `realtime.send` from the database: queued / destroyed / applied / shuffle / frozen |
| Realtime Presence | Who is painting now, which Destroyers are loaded |
| Realtime Authorization | Private `poster` channel, RLS on `realtime.messages` |
| Storage | Photo tiles (`photos` bucket) |

## Run locally

```bash
pnpm install
echo "VITE_SUPABASE_URL=...\nVITE_SUPABASE_KEY=..." > .env.local
pnpm dev
```

Schema: `supabase/migrations/`.
