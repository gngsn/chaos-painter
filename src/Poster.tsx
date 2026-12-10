import { useState } from 'react'
import { Motif } from './motifs'
import { PALETTE, type Cell, type Command } from './lib/supabase'

const AREAS = ['a', 'b', 'c', 'd', 'e', 'f']
// Base cells that are taller than wide split top/bottom first.
const TALL = new Set(['2'])
const RINGS = ['green', 'pink', 'red']

// Where a command aimed at `key` will land now (the cell may have split since).
export function leafOf(map: Map<string, Cell>, key: string) {
  let k = key
  while (map.get(k)?.split) k = `${k}.1`
  return k
}

function age(iso: string, now: number) {
  const s = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000))
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
}

function patternCss(pattern: string | null, color: string) {
  switch (pattern) {
    case 'stripes':
      return `repeating-linear-gradient(0deg, ${color} 0 10%, transparent 10% 20%)`
    case 'checker':
      return `repeating-conic-gradient(${color} 0 25%, transparent 0 50%) 0 0 / 25% 25%`
    case 'dots':
      return `radial-gradient(${color} 22%, transparent 24%) 0 0 / 20% 20%`
    case 'diagonal':
      return `repeating-linear-gradient(45deg, ${color} 0 8%, transparent 8% 16%)`
    default:
      return undefined
  }
}

function TileArt({ cell }: { cell: Cell }) {
  const bg = PALETTE[cell.bg] ?? cell.bg
  const fg = PALETTE[cell.fg] ?? cell.fg
  const patternColor = PALETTE[cell.fg === 'black' ? 'white' : 'black']
  let content: React.ReactNode
  if (cell.photo_url) {
    content = cell.duotone ? (
      <div className="duo" style={{ background: fg }}>
        <img src={cell.photo_url} alt="" />
        <div className="duo-light" style={{ background: bg }} />
      </div>
    ) : (
      <img className="photo" src={cell.photo_url} alt="" />
    )
  } else {
    content = (
      <div className="art" style={{ transform: `rotate(${cell.rotate}deg)` }}>
        {Array.from({ length: cell.outline }).map((_, i) => (
          <div key={i} className="ring" style={{ inset: `${4 + i * 7}%`, borderColor: PALETTE[RINGS[i % 3]] }} />
        ))}
        <div className={cell.frame ? 'frame' : 'noframe'} style={cell.frame ? { background: PALETTE.black } : undefined}>
          {cell.motif && <Motif name={cell.motif} fg={fg} bg={cell.frame ? PALETTE.black : bg} />}
          {cell.glyph && (
            <span className="glyph" style={{ color: cell.motif ? (cell.frame ? PALETTE.white : bg) : fg }}>
              {cell.glyph}
            </span>
          )}
        </div>
      </div>
    )
  }
  return (
    <div className="tile-art" style={{ background: bg }}>
      {cell.pattern && <div className="pattern" style={{ background: patternCss(cell.pattern, patternColor) }} />}
      {content}
    </div>
  )
}

type Shared = {
  now: number
  onPick?: (k: string) => void
  preview?: (c: Cell) => Cell | null
  incoming?: Map<string, Command[]>
  shootable?: boolean
}

function Tile({ cell, now, onPick, preview, incoming, shootable }: Shared & { cell: Cell }) {
  const [hover, setHover] = useState(false)
  const coming = incoming?.get(cell.key) ?? []
  const next = coming[0]
  const ghost = hover && preview ? preview(cell) : null
  return (
    <button
      className={`tile ${coming.length ? 'incoming' : ''} ${shootable && coming.length ? 'shootable' : ''}`}
      onClick={onPick ? () => onPick(cell.key) : undefined}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      disabled={!onPick}
    >
      <TileArt cell={cell} />
      {ghost && (
        <div className="ghost">
          <TileArt cell={ghost} />
          <span className="ghost-label">tap to send</span>
        </div>
      )}
      <span className="meta tl">*{cell.author ?? 'nobody'}</span>
      <span className="meta br">
        {cell.shield > 0 && `🛡×${cell.shield} · `}
        {age(cell.born_at, now)}
      </span>
      {cell.note && <span className="meta note">{cell.note}</span>}
      {next && (
        <span className="incoming-label">
          {shootable ? '💥 TAP TO SHOOT · ' : 'INCOMING · '}
          {next.kind === 'make' ? '✍️' : '🎨'} {next.actor_name} · {Math.max(0, Math.ceil((new Date(next.execute_at).getTime() - now) / 1000))}s
          {coming.length > 1 && ` (+${coming.length - 1})`}
        </span>
      )}
    </button>
  )
}

function Node({ k, map, depth, dir, ...rest }: Shared & { k: string; map: Map<string, Cell>; depth: number; dir: number }) {
  const cell = map.get(k)
  if (!cell) return <div className="tile empty" />
  if (!cell.split) return <Tile cell={cell} {...rest} />
  return (
    <div className="split" style={{ flexDirection: (dir + depth) % 2 === 0 ? 'row' : 'column' }}>
      <Node k={`${k}.0`} map={map} depth={depth + 1} dir={dir} {...rest} />
      <Node k={`${k}.1`} map={map} depth={depth + 1} dir={dir} {...rest} />
    </div>
  )
}

export function Poster({ cells, queue, ...rest }: Shared & { cells: Cell[]; queue?: Command[] }) {
  const map = new Map(cells.map((c) => [c.key, c]))
  const incoming = new Map<string, Command[]>()
  for (const q of queue ?? []) {
    const k = leafOf(map, q.target)
    incoming.set(k, [...(incoming.get(k) ?? []), q])
  }
  return (
    <div className="poster">
      {['0', '1', '2', '3', '4', '5'].map((k, i) => (
        <div key={k} className="slot" style={{ gridArea: AREAS[i] }}>
          <Node k={k} map={map} depth={0} dir={TALL.has(k) ? 1 : 0} incoming={incoming} {...rest} />
        </div>
      ))}
    </div>
  )
}
