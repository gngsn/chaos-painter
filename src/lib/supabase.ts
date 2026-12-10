import { createClient } from '@supabase/supabase-js'

// Publishable values (safe to ship); env vars override them.
const URL = (import.meta.env.VITE_SUPABASE_URL as string) || 'https://kylxqxtrdofuolgxzdoj.supabase.co'
const KEY = (import.meta.env.VITE_SUPABASE_KEY as string) || 'sb_publishable_xtF4QLf6wXggD-d5AbBBFg_gHUkQ4dR'

export const supabase = createClient(URL, KEY)

export type Role = 'maker' | 'painter' | 'destroyer'

export type Cell = {
  key: string
  parent: string | null
  split: boolean
  motif: string | null
  glyph: string | null
  photo_url: string | null
  bg: string
  fg: string
  pattern: string | null
  outline: number
  rotate: number
  frame: boolean
  duotone: boolean
  shield: number
  note: string | null
  author: string | null
  born_at: string
}

export type Command = {
  id: number
  actor_name: string
  kind: 'make' | 'paint'
  target: string
  payload: Record<string, string>
  status: string
  execute_at: string
  created_at: string
}

export type Player = {
  id: string
  name: string
  role: Role
  last_destroy_at: string | null
}

export const PALETTE: Record<string, string> = {
  orange: '#F2552C',
  cream: '#FBF3E6',
  indigo: '#4F4FC4',
  butter: '#F8F4AE',
  lilac: '#D8A2DE',
  peach: '#F9C4A2',
  maroon: '#640B0B',
  sky: '#A8C8F4',
  olive: '#9AAA10',
  lime: '#C3E05A',
  // legacy names from the first palette
  red: '#F2552C',
  yellow: '#F8F4AE',
  blue: '#4F4FC4',
  pink: '#D8A2DE',
  green: '#9AAA10',
  black: '#640B0B',
  white: '#FBF3E6',
}

// Background / ink pairs that always look good together.
export const PAIRS: [string, string][] = [
  ['orange', 'lilac'],
  ['cream', 'orange'],
  ['indigo', 'sky'],
  ['butter', 'indigo'],
  ['lilac', 'peach'],
  ['peach', 'maroon'],
  ['maroon', 'lime'],
  ['sky', 'butter'],
  ['olive', 'cream'],
]
export const randomPair = () => PAIRS[Math.floor(Math.random() * PAIRS.length)]
export const COLORS = ['orange', 'cream', 'indigo', 'butter', 'lilac', 'peach', 'maroon', 'sky', 'olive', 'lime']
