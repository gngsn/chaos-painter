import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase, PALETTE, PAIRS, randomPair, type Cell, type Command, type Player, type Role } from './lib/supabase'
import { Poster, leafOf, patternCss } from './Poster'
import { Motif } from './motifs'
import { Landing } from './Landing'

type Toast = { id: number; text: string; tone: 'boom' | 'info' | 'good' }
type Edition = { id: number; cells: Cell[]; stats: Record<string, number>; frozen_at: string }

const ROLE: Record<Role, { icon: string; label: string; line: string }> = {
  maker: { icon: '✍️', label: 'MAKER', line: 'Pick a shape, then tap the poster' },
  painter: { icon: '🎨', label: 'PAINTER', line: 'Decorate a tile. Decorated tiles get a 🛡 and are harder to cover' },
  destroyer: { icon: '💣', label: 'DESTROYER', line: 'Tap a dashed tile to shoot it down' },
}
const SHAPES = ['bloom', 'star', 'burst', 'eye', 'ring', 'heart', 'arrows', 'flower', 'moon']
const TOOLS = [
  { id: 'color', icon: '🎨', label: 'Color' },
  { id: 'pattern', icon: '▤', label: 'Pattern' },
  { id: 'outline', icon: '◎', label: 'Rings' },
] as const
const PATTERNS = ['stripes', 'checker', 'dots', 'diagonal', 'none']
const play = location.pathname.startsWith('/play') || new URLSearchParams(location.search).has('play')

function mmss(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export default function App() {
  const [me, setMe] = useState<Player | null>(null)
  const [cells, setCells] = useState<Cell[]>([])
  const [queue, setQueue] = useState<Command[]>([])
  const [online, setOnline] = useState(0)
  const [edition, setEdition] = useState(1)
  const [editions, setEditions] = useState<Edition[] | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [flash, setFlash] = useState<string | null>(null)
  const [now, setNow] = useState(Date.now())
  const [error, setError] = useState<string | null>(null)
  const [entered, setEntered] = useState(play)

  // Maker / painter choices. Colors come from curated pairs.
  const [shape, setShape] = useState<string | null>(null)
  const [glyph, setGlyph] = useState('')
  const [typing, setTyping] = useState(false)
  const [photo, setPhoto] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [pair, setPair] = useState(randomPair)
  const [tool, setTool] = useState<string | null>(null)
  const [nextPattern, setNextPattern] = useState(PATTERNS[0])

  const meRef = useRef<Player | null>(null)
  meRef.current = me
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null)
  const prevRole = useRef<Role | null>(null)

  const toast = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t.slice(-3), { id, text, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000)
  }, [])

  const refresh = useCallback(async () => {
    const [c, q, e, p] = await Promise.all([
      supabase.from('cells').select('*'),
      supabase.from('commands').select('*').eq('status', 'pending').order('execute_at'),
      supabase.from('edition_state').select('current').single(),
      meRef.current ? supabase.from('participants').select('*').eq('id', meRef.current.id).single() : Promise.resolve({ data: null }),
    ])
    if (c.data) setCells(c.data as Cell[])
    if (q.data) setQueue(q.data as Command[])
    if (e.data) setEdition(e.data.current)
    if (p.data) setMe(p.data as Player)
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  // After ENTER: anonymous sign-in, join, subscribe.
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
      meRef.current = data as Player
      setMe(data as Player)
      await refresh()
      await supabase.realtime.setAuth()
      const ch = supabase.channel('poster', { config: { private: true, presence: { key: (data as Player).id } } })
      ch.on('broadcast', { event: '*' }, ({ event, payload }) => {
        const mine = meRef.current?.name
        if (event === 'destroyed') {
          if (payload.victim === mine) toast(`💥 ${payload.by} shot down your change`, 'boom')
          else if (payload.by !== mine) toast(`💥 ${payload.by} shot down ${payload.victim}`, 'boom')
        } else if (event === 'applied' && payload.actor === mine) {
          toast('✓ Your change landed', 'good')
        } else if (event === 'frozen') {
          setFlash(`❄ EDITION #${payload.edition} FROZEN`)
          setTimeout(() => setFlash(null), 3500)
        }
        refresh()
      })
      ch.on('presence', { event: 'sync' }, () => setOnline(Object.keys(ch.presenceState()).length))
      ch.subscribe(async (status) => {
        if (status === 'SUBSCRIBED' && meRef.current) await ch.track({ name: meRef.current.name })
      })
      channelRef.current = ch
    })()
    return () => {
      cancelled = true
      channelRef.current?.unsubscribe()
    }
  }, [entered, refresh, toast])

  // Big flash whenever my role changes.
  useEffect(() => {
    if (!me) return
    if (prevRole.current && prevRole.current !== me.role) {
      setFlash(`YOU ARE NOW ${ROLE[me.role].icon} ${ROLE[me.role].label}`)
      setTimeout(() => setFlash(null), 2200)
      setShape(null)
      setTool(null)
    }
    prevRole.current = me.role
  }, [me])

  // Alone as a Destroyer? Ask the server to switch to a useful role.
  const lonelyCheck = useRef(0)
  useEffect(() => {
    if (!me || me.role !== 'destroyer' || queue.length > 0 || online > 1) return
    if (Date.now() - lonelyCheck.current < 8000) return
    lonelyCheck.current = Date.now()
    supabase.rpc('leave_destroyer').then(({ data }) => {
      if (data && (data as Player).role !== 'destroyer') {
        toast('Nobody else is here to shoot, so you got a new power', 'info')
        setMe(data as Player)
      }
    })
  }, [me, queue.length, online, now, toast])

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250)
    const p = setInterval(() => refresh(), 4000)
    return () => {
      clearInterval(t)
      clearInterval(p)
    }
  }, [refresh])
  // Safety net: if a command is overdue, nudge the queue.
  useEffect(() => {
    if (queue.some((c) => new Date(c.execute_at).getTime() < now - 2500)) supabase.rpc('apply_due').then(() => refresh())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Math.floor(now / 2000)])

  const act = async (fn: string, args: Record<string, unknown>) => {
    const { error } = await supabase.rpc(fn, args)
    if (error) toast(`⛔ ${error.message}`, 'boom')
    else if (fn === 'enqueue') toast('🚀 Sent! Landing in a few seconds… unless a 💣 shoots it', 'good')
    refresh()
    return !error
  }

  const map = new Map(cells.map((c) => [c.key, c]))
  const reloadLeft = me?.last_destroy_at ? new Date(me.last_destroy_at).getTime() + 12000 - now : 0
  const makerReady = !!(shape || glyph || photo)

  const onPick = async (key: string) => {
    if (!me) return
    if (me.role === 'maker') {
      if (!makerReady) return toast('👇 First pick a shape in the dock')
      const ok = await act('enqueue', {
        p_kind: 'make',
        p_target: key,
        p_payload: { motif: photo ? null : shape, glyph, bg: pair[0], fg: pair[1], photo_url: photo },
      })
      if (ok) setPhoto(null)
    } else if (me.role === 'painter') {
      if (!tool) return toast('👇 First pick a tool in the dock')
      const ok = await act('enqueue', {
        p_kind: 'paint',
        p_target: key,
        p_payload: { tool, bg: pair[0], fg: pair[1], value: nextPattern },
      })
    } else {
      const target = queue.find((q) => leafOf(map, q.target) === key)
      if (!target) return toast('Nothing incoming here. Wait for a dashed tile.')
      act('destroy', { p_command: target.id })
    }
  }

  const preview = (c: Cell): Cell | null => {
    if (!me) return null
    if (me.role === 'maker' && makerReady) {
      return { ...c, motif: photo ? null : shape, glyph: glyph || null, photo_url: photo, bg: pair[0], fg: pair[1], pattern: null, outline: 0, rotate: 0, frame: false }
    }
    if (me.role === 'painter' && tool === 'color') return { ...c, bg: pair[0], fg: pair[1] }
    if (me.role === 'painter' && tool === 'pattern') return { ...c, pattern: nextPattern === 'none' ? null : nextPattern }
    if (me.role === 'painter' && tool === 'outline') return { ...c, outline: (c.outline + 1) % 4 }
    return null
  }

  const upload = async (file: File) => {
    setUploading(true)
    const path = `${me?.id}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.]/g, '')}`
    const { error } = await supabase.storage.from('photos').upload(path, file)
    setUploading(false)
    if (error) return toast(`⛔ ${error.message}`, 'boom')
    setPhoto(supabase.storage.from('photos').getPublicUrl(path).data.publicUrl)
    setShape(null)
    toast('📷 Photo ready. Tap the poster to place it', 'good')
  }

  const openEditions = async () => {
    const { data } = await supabase.from('editions').select('*').order('id', { ascending: false })
    setEditions((data as Edition[]) ?? [])
  }

  if (error) return <div className="boot">⛔ {error}</div>
  if (!me) return <Landing cells={cells} now={now} edition={edition} entering={entered} onEnter={() => (history.pushState(null, '', '/play'), setEntered(true))} />

  const role = ROLE[me.role]
  const shuffleAt = Math.ceil((now + 1) / 180000) * 180000
  const freezeAt = Math.ceil((now + 1) / 3600000) * 3600000

  return (
    <div className="game">
      {flash && <div className="flash">{flash}</div>}

      <div className="pill glass-ui">
        <b className="live-dot" /> LIVE · {Math.max(1, online)} painting · 🔄 roles {mmss(shuffleAt - now)} · ❄ freezes {mmss(freezeAt - now)} ·{' '}
        <button className="pill-link" onClick={openEditions}>
          Edition #{edition}
        </button>
      </div>

      <div className="stage">
        <Poster cells={cells} queue={queue} now={now} onPick={onPick} preview={preview} shootable={me.role === 'destroyer' && reloadLeft <= 0} />
      </div>

      <div className={`dock glass-ui role-${me.role}`}>
        <div className="dock-line">
          <span className="dock-role">
            {role.icon} {role.label}
          </span>
          <span className="dock-hint">{role.line}</span>
          <span className="dock-me">{me.name}</span>
        </div>

        {me.role === 'maker' && (
          <div className="dock-row">
            {SHAPES.map((m) => (
              <button
                key={m}
                className={`dock-btn ${shape === m && !photo ? 'on' : ''}`}
                style={{ background: PALETTE[pair[0]] }}
                onClick={() => (setShape(shape === m ? null : m), setPhoto(null))}
                title={m}
              >
                <Motif name={m} fg={PALETTE[pair[1]]} bg={PALETTE[pair[0]]} />
              </button>
            ))}
            <span className="dock-sep" />
            {typing ? (
              <input
                className="dock-input"
                autoFocus
                value={glyph}
                maxLength={3}
                placeholder="ABC"
                onChange={(e) => setGlyph(e.target.value)}
                onBlur={() => setTyping(false)}
                onKeyDown={(e) => e.key === 'Enter' && setTyping(false)}
              />
            ) : (
              <button className={`dock-btn text ${glyph ? 'on' : ''}`} onClick={() => setTyping(true)} title="letters (3 max)">
                {glyph || 'Aa'}
              </button>
            )}
            <label className={`dock-btn text ${photo ? 'on' : ''}`} title="photo">
              {uploading ? '…' : '📷'}
              <input type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
            </label>
          </div>
        )}
        {me.role === 'painter' && tool === 'pattern' && (
          <div className="dock-row swatches">
            {PATTERNS.map((p) => (
              <button key={p} className={`pattern-swatch ${nextPattern === p ? 'on' : ''}`} onClick={() => setNextPattern(p)} title={p}>
                <i style={{ background: p === 'none' ? undefined : patternCss(p, PALETTE.maroon) }} />
                <span>{p}</span>
              </button>
            ))}
          </div>
        )}
        {(me.role === 'maker' || (me.role === 'painter' && tool === 'color')) && (
          <div className="dock-row swatches">
            {PAIRS.map(([b, f]) => (
              <button
                key={b + f}
                className={`swatch ${pair[0] === b && pair[1] === f ? 'on' : ''}`}
                style={{ background: PALETTE[b] }}
                onClick={() => setPair([b, f])}
                title={`${b} + ${f}`}
              >
                <i style={{ background: PALETTE[f] }} />
              </button>
            ))}
          </div>
        )}

        {me.role === 'painter' && (
          <div className="dock-row">
            {TOOLS.map((t) => (
              <button key={t.id} className={`dock-tool ${tool === t.id ? 'on' : ''}`} onClick={() => setTool(tool === t.id ? null : t.id)}>
                <span>{t.icon}</span> {t.label}
              </button>
            ))}
          </div>
        )}

        {me.role === 'destroyer' && (
          <div className="dock-row">
            <div className="reload-bar">
              <i style={{ width: `${reloadLeft > 0 ? 100 - (reloadLeft / 12000) * 100 : 100}%` }} />
              <span>{reloadLeft > 0 ? `Reloading ${Math.ceil(reloadLeft / 1000)}s` : queue.length ? 'LOADED · tap a dashed tile!' : 'LOADED · waiting for targets…'}</span>
            </div>
          </div>
        )}
      </div>

      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast glass-ui ${t.tone}`}>
            {t.text}
          </div>
        ))}
      </div>

      {editions && (
        <div className="modal" onClick={() => setEditions(null)}>
          <div className="modal-body glass-ui" onClick={(e) => e.stopPropagation()}>
            <h2>Editions</h2>
            <p>On the hour, the poster freezes, unfinished, and a new one begins.</p>
            {editions.length === 0 && <p>No edition has frozen yet.</p>}
            {editions.map((e) => (
              <div key={e.id} className="edition">
                <div className="edition-head">
                  Edition #{e.id} · frozen {new Date(e.frozen_at).toLocaleTimeString()} · {e.stats.painters ?? 0} painters · {e.stats.commands ?? 0} changes ·{' '}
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
