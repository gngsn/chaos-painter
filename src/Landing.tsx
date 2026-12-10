import { Poster } from './Poster'
import { Motif } from './motifs'
import { PALETTE, type Cell } from './lib/supabase'

const FLOATERS: { m: string; fg: string; bg: string; x: number; y: number; s: number; d: number }[] = [
  { m: 'bloom', fg: 'lilac', bg: 'orange', x: 6, y: 10, s: 150, d: 0 },
  { m: 'eye', fg: 'sky', bg: 'indigo', x: 78, y: 6, s: 170, d: 1.2 },
  { m: 'bloom', fg: 'maroon', bg: 'peach', x: 84, y: 66, s: 140, d: 0.6 },
  { m: 'flower', fg: 'indigo', bg: 'butter', x: 4, y: 70, s: 160, d: 1.8 },
  { m: 'star', fg: 'lime', bg: 'maroon', x: 46, y: 82, s: 110, d: 0.9 },
  { m: 'bloom', fg: 'cream', bg: 'olive', x: 40, y: 2, s: 90, d: 2.4 },
]

function mmss(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export function Landing({ cells, now, edition, onEnter, entering }: { cells: Cell[]; now: number; edition: number; onEnter: () => void; entering: boolean }) {
  const tiles = cells.filter((c) => !c.split).length
  const freezeAt = Math.ceil((now + 1) / 3600000) * 3600000
  return (
    <div className="landing">
      <div className="landing-poster">
        <Poster cells={cells} now={now} />
      </div>
      <div className="landing-type" aria-hidden>
        <span>CHAOS</span>
        <span>PAINTER</span>
      </div>
      {FLOATERS.map((f, i) => (
        <div
          key={i}
          className="floater"
          style={{ left: `${f.x}%`, top: `${f.y}%`, width: f.s, height: f.s, background: PALETTE[f.bg], animationDelay: `${f.d}s` }}
        >
          <Motif name={f.m} fg={PALETTE[f.fg]} bg={PALETTE[f.bg]} />
        </div>
      ))}

      <div className="glass">
        <div className="glass-live">
          <i /> LIVE · Edition #{edition} · {tiles} tiles · freezes in {mmss(freezeAt - now)}
        </div>
        <h1 className="glass-title">
          Chaos
          <br />
          Painter
        </h1>
        <p className="glass-tag">
          One shared poster.
          <br />
          Every change waits in line.
          <br />
          Anyone can be shot down.
        </p>
        <div className="glass-roles">
          <span>✍️ Maker</span>
          <span>🎨 Painter</span>
          <span>💣 Destroyer</span>
        </div>
        <p className="glass-small">You get one random power. It changes every 3 minutes. On the hour the poster freezes, unfinished.</p>
        <button className="glass-enter" onClick={onEnter} disabled={entering}>
          {entering ? 'Entering…' : 'ENTER →'}
        </button>
      </div>
    </div>
  )
}
