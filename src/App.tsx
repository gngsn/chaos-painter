import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase, COLORS, PALETTE, type Cell, type Command, type Player, type Role } from './lib/supabase'
import { Poster } from './Poster'
import { Motif, MOTIF_NAMES } from './motifs'
import { Landing } from './Landing'

type Toast = { id: number; text: string; tone: 'boom' | 'info' | 'good' }
type Edition = { id: number; cells: Cell[]; stats: Record<string, number>; frozen_at: string }

const ROLE_INFO: Record<Role, { icon: string; label: string; hint: string }> = {
  maker: { icon: '✍️', label: 'MAKER', hint: 'Make a tile, then click a cell. It lands after 8s, if nobody shoots it.' },
  painter: { icon: '🎨', label: 'PAINTER', hint: 'Pick a tool, then click a cell. Every paint adds a shield.' },
  destroyer: { icon: '💣', label: 'DESTROYER', hint: 'Click a command in the queue to shoot it down. 12s reload.' },
}
const TOOLS = ['color', 'pattern', 'outline', 'rotate', 'frame', 'duotone'] as const
const PATTERNS = ['stripes', 'checker', 'dots', 'diagonal', 'none']

function mmss(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export default function App() {
  const [me, setMe] = useState<Player | null>(null)
  const [cells, setCells] = useState<Cell[]>([])
  const [queue, setQueue] = useState<Command[]>([])
  const [destroyers, setDestroyers] = useState<Player[]>([])
  const [online, setOnline] = useState<Record<string, { name: string; role: Role }>>({})
  const [edition, setEdition] = useState(1)
  const [editions, setEditions] = useState<Edition[] | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [flash, setFlash] = useState<string | null>(null)
  const [now, setNow] = useState(Date.now())
  const [error, setError] = useState<string | null>(null)
  const [entered, setEntered] = useState(() => new URLSearchParams(location.search).has('play'))

  // Maker state
  const [motif, setMotif] = useState<string | null>('star')
  const [glyph, setGlyph] = useState('')
  const [bg, setBg] = useState('yellow')
  const [fg, setFg] = useState('black')
  const [photo, setPhoto] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  // Painter state
  const [tool, setTool] = useState<(typeof TOOLS)[number]>('color')
  const [pattern, setPattern] = useState('stripes')

  const meRef = useRef<Player | null>(null)
  meRef.current = me
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null)

  const toast = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t.slice(-4), { id, text, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500)
  }, [])

  const refresh = useCallback(async () => {
    const [c, q, d, e, p] = await Promise.all([
      supabase.from('cells').select('*'),
      supabase.from('commands').select('*').eq('status', 'pending').order('execute_at'),
      supabase.from('participants').select('id,name,role,last_destroy_at').eq('role', 'destroyer'),
      supabase.from('edition_state').select('current').single(),
      meRef.current ? supabase.from('participants').select('*').eq('id', meRef.current.id).single() : Promise.resolve({ data: null }),
    ])
    if (c.data) setCells(c.data as Cell[])
    if (q.data) setQueue(q.data as Command[])
    if (d.data) setDestroyers(d.data as Player[])
    if (e.data) setEdition(e.data.current)
    if (p.data) setMe(p.data as Player)
  }, [])

  // Before entering: show the live poster read-only.
  useEffect(() => {
    refresh()
  }, [refresh])

  // Boot (after ENTER): anonymous sign-in, join, subscribe.
  useEffect(() => {
    if (!entered) return
    let cancelled = false
    ;(async () => {
      const { data: s } = await supabase.auth.getSession()
      if (!s.session) {
        const { error } = await supabase.auth.signInAnonymously()
        if (error) return setError(error.message)
      }
      const { data, error } = await supabase.rpc('join_game')
      if (error) return setError(error.message)
      if (cancelled) return
      setMe(data as Player)
      meRef.current = data as Player
      await refresh()
      await supabase.realtime.setAuth()
      const ch = supabase.channel('poster', { config: { private: true, presence: { key: (data as Player).id } } })
      ch.on('broadcast', { event: '*' }, ({ event, payload }) => {
        const mine = meRef.current?.name
        if (event === 'destroyed') {
          if (payload.victim === mine) {
            toast(`💥 ${payload.by} shot down your command`, 'boom')
          } else toast(`💥 ${payload.by} shot down ${payload.victim}`, 'boom')
        } else if (event === 'applied' && payload.actor === mine) {
          toast(`✓ Your command landed on ${payload.target}`, 'good')
        } else if (event === 'shuffle') {
          setFlash('ROLE SHUFFLE')
          setTimeout(() => setFlash(null), 2200)
        } else if (event === 'frozen') {
          setFlash(`EDITION #${payload.edition} FROZEN`)
          setTimeout(() => setFlash(null), 3500)
        }
        refresh()
      })
      ch.on('presence', { event: 'sync' }, () => {
        const st = ch.presenceState<{ name: string; role: Role }>()
        const o: Record<string, { name: string; role: Role }> = {}
        for (const [k, v] of Object.entries(st)) if (v[0]) o[k] = { name: v[0].name, role: v[0].role }
        setOnline(o)
      })
      ch.subscribe(async (status) => {
        if (status === 'SUBSCRIBED' && meRef.current) {
          await ch.track({ name: meRef.current.name, role: meRef.current.role })
        }
      })
      channelRef.current = ch
    })()
    return () => {
      cancelled = true
      channelRef.current?.unsubscribe()
    }
  }, [entered, refresh, toast])

  // Re-announce presence when my role changes.
  useEffect(() => {
    if (me && channelRef.current) channelRef.current.track({ name: me.name, role: me.role })
  }, [me?.role, me?.name, me])

  // Clock + safety net: poll state, and nudge the queue if a command is overdue.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250)
    const p = setInterval(() => {
      refresh()
    }, 4000)
    return () => {
      clearInterval(t)
      clearInterval(p)
    }
  }, [refresh])
  useEffect(() => {
    if (queue.some((c) => new Date(c.execute_at).getTime() < now - 2500)) {
      supabase.rpc('apply_due').then(() => refresh())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Math.floor(now / 2000)])

  const act = async (fn: string, args: Record<string, unknown>) => {
    const { error } = await supabase.rpc(fn, args)
    if (error) toast(`⛔ ${error.message}`, 'boom')
    refresh()
  }

  const onPick = (key: string) => {
    if (!me) return
    if (me.role === 'maker') {
      if (!motif && !glyph && !photo) return toast('Pick a motif, a glyph or a photo first')
      act('enqueue', { p_kind: 'make', p_target: key, p_payload: { motif: photo ? null : motif, glyph, bg, fg, photo_url: photo } })
      setPhoto(null)
    } else if (me.role === 'painter') {
      act('enqueue', { p_kind: 'paint', p_target: key, p_payload: { tool, bg, fg, value: pattern } })
    } else {
      toast('Destroyers shoot commands in the queue, not cells.')
    }
  }

  const upload = async (file: File) => {
    setUploading(true)
    const path = `${me?.id}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.]/g, '')}`
    const { error } = await supabase.storage.from('photos').upload(path, file)
    setUploading(false)
    if (error) return toast(`⛔ ${error.message}`, 'boom')
    setPhoto(supabase.storage.from('photos').getPublicUrl(path).data.publicUrl)
    toast('Photo ready. Click a cell to queue it.', 'good')
  }

  const openEditions = async () => {
    const { data } = await supabase.from('editions').select('*').order('id', { ascending: false })
    setEditions((data as Edition[]) ?? [])
  }

  if (error) return <div className="boot">⛔ {error}</div>
  if (!me) return <Landing cells={cells} now={now} edition={edition} entering={entered} onEnter={() => setEntered(true)} />

  const info = ROLE_INFO[me.role]
  const shuffleAt = Math.ceil((now + 1) / 180000) * 180000
  const freezeAt = Math.ceil((now + 1) / 3600000) * 3600000
  const reloadLeft = me.last_destroy_at ? new Date(me.last_destroy_at).getTime() + 12000 - now : 0
  const onlineDestroyers = destroyers.filter((d) => online[d.id])

  return (
    <div className="frame-outer">
      {flash && <div className="flash">{flash}</div>}
      <header>
        <h1>
          CHAOS <span>PAINTER</span>
        </h1>
        <div className="stats">
          <b>● {Math.max(1, Object.keys(online).length)}</b> painting now
          <span>🔄 shuffle {mmss(shuffleAt - now)}</span>
          <span>
            ❄ Edition #{edition} freezes in {mmss(freezeAt - now)}
          </span>
          <button className="link" onClick={openEditions}>
            past editions
          </button>
        </div>
      </header>

      <main>
        <Poster cells={cells} now={now} onPick={me.role !== 'destroyer' ? onPick : undefined} />

        <aside className={`panel role-${me.role}`}>
          <div className="you">
            You are <b>{me.name}</b>
          </div>
          <div className="role">
            {info.icon} {info.label}
          </div>
          <p className="hint">{info.hint}</p>

          {me.role === 'maker' && (
            <>
              <div className="label">Motif</div>
              <div className="motifs">
                {MOTIF_NAMES.map((m) => (
                  <button key={m} className={motif === m && !photo ? 'on' : ''} onClick={() => (setMotif(motif === m ? null : m), setPhoto(null))} title={m}>
                    <Motif name={m} fg={PALETTE[fg]} bg={PALETTE[bg]} />
                  </button>
                ))}
              </div>
              <div className="label">Glyph (3 max)</div>
              <input value={glyph} maxLength={3} onChange={(e) => setGlyph(e.target.value)} placeholder="R, 6, SVG…" />
              <ColorRow label="Background" value={bg} onChange={setBg} />
              <ColorRow label="Ink" value={fg} onChange={setFg} />
              <label className="upload">
                {uploading ? 'Uploading…' : photo ? '📷 Photo ready' : '📷 Use a photo'}
                <input type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
              </label>
            </>
          )}

          {me.role === 'painter' && (
            <>
              <div className="label">Tool</div>
              <div className="tools">
                {TOOLS.map((t) => (
                  <button key={t} className={tool === t ? 'on' : ''} onClick={() => setTool(t)}>
                    {t}
                  </button>
                ))}
              </div>
              {tool === 'color' && (
                <>
                  <ColorRow label="Background" value={bg} onChange={setBg} />
                  <ColorRow label="Ink" value={fg} onChange={setFg} />
                </>
              )}
              {tool === 'pattern' && (
                <div className="tools">
                  {PATTERNS.map((p) => (
                    <button key={p} className={pattern === p ? 'on' : ''} onClick={() => setPattern(p)}>
                      {p}
                    </button>
                  ))}
                </div>
              )}
              {tool === 'duotone' && <p className="hint">Works on photo tiles: turns them into two palette colors.</p>}
            </>
          )}

          {me.role === 'destroyer' && (
            <div className={`reload ${reloadLeft > 0 ? 'wait' : 'ready'}`}>{reloadLeft > 0 ? `Reloading ${Math.ceil(reloadLeft / 1000)}s` : 'LOADED. Pick a target ↓'}</div>
          )}

          <div className="destroyers">
            💣 {onlineDestroyers.length === 0 && 'no destroyers online'}
            {onlineDestroyers.map((d) => {
              const left = d.last_destroy_at ? new Date(d.last_destroy_at).getTime() + 12000 - now : 0
              return (
                <span key={d.id} className={left > 0 ? 'wait' : 'ready'}>
                  {d.name} {left > 0 ? `(${Math.ceil(left / 1000)}s)` : 'loaded'}
                </span>
              )
            })}
          </div>
        </aside>
      </main>

      <section className="belt">
        <div className="belt-label">QUEUE ▸</div>
        {queue.length === 0 && <div className="belt-empty">Nothing in line. Make something.</div>}
        {queue.map((c) => {
          const total = new Date(c.execute_at).getTime() - new Date(c.created_at).getTime()
          const left = new Date(c.execute_at).getTime() - now
          const pct = Math.max(0, Math.min(100, (left / total) * 100))
          return (
            <button
              key={c.id}
              className={`cmd ${me.role === 'destroyer' ? 'target' : ''} ${c.actor_name === me.name ? 'mine' : ''}`}
              onClick={me.role === 'destroyer' ? () => act('destroy', { p_command: c.id }) : undefined}
            >
              <span>
                {c.kind === 'make' ? '✍️' : '🎨'} {c.actor_name} → {c.target}{' '}
                {c.kind === 'make' ? (c.payload.photo_url ? '📷' : `${c.payload.motif ?? ''} ${c.payload.glyph ?? ''}`) : c.payload.tool}
              </span>
              <span className="bar">
                <i style={{ width: `${pct}%` }} />
              </span>
              <span className="secs">{Math.max(0, Math.ceil(left / 1000))}s</span>
            </button>
          )
        })}
      </section>

      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`}>
            {t.text}
          </div>
        ))}
      </div>

      {editions && (
        <div className="modal" onClick={() => setEditions(null)}>
          <div className="modal-body" onClick={(e) => e.stopPropagation()}>
            <h2>Past editions</h2>
            {editions.length === 0 && <p>No edition has frozen yet. The first one freezes on the hour.</p>}
            {editions.map((e) => (
              <div key={e.id} className="edition">
                <div className="edition-head">
                  Edition #{e.id} · frozen {new Date(e.frozen_at).toLocaleTimeString()} · {e.stats.painters ?? 0} painters · {e.stats.commands ?? 0} commands ·{' '}
                  {e.stats.shot ?? 0} shot down
                </div>
                <Poster cells={e.cells} now={new Date(e.frozen_at).getTime()} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (c: string) => void }) {
  return (
    <>
      <div className="label">{label}</div>
      <div className="colors">
        {COLORS.map((c) => (
          <button key={c} className={value === c ? 'on' : ''} style={{ background: PALETTE[c] }} onClick={() => onChange(c)} title={c} />
        ))}
      </div>
    </>
  )
}
