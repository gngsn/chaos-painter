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
  red: '#E8322B',
  yellow: '#F5C842',
  blue: '#1F3FE0',
  pink: '#F08BE8',
  green: '#4E9A2E',
  black: '#111111',
  white: '#F4F1EA',
}
export const COLORS = Object.keys(PALETTE)
