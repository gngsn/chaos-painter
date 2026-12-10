// Twelve flat geometric motifs. Each draws in `fg`, with `bg` for cut-outs.
type P = { fg: string; bg: string }

const star = (n: number, r1: number, r2: number) => {
  const pts: string[] = []
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 === 0 ? r1 : r2
    const a = (Math.PI * i) / n - Math.PI / 2
    pts.push(`${50 + r * Math.cos(a)},${50 + r * Math.sin(a)}`)
  }
  return pts.join(' ')
}

const bloom = () => {
  const pts: string[] = []
  for (let i = 0; i < 120; i++) {
    const a = (Math.PI * 2 * i) / 120
    const r = 38 + 8 * Math.cos(a * 12)
    pts.push(`${(50 + r * Math.cos(a)).toFixed(2)},${(50 + r * Math.sin(a)).toFixed(2)}`)
  }
  return pts.join(' ')
}
const BLOOM = bloom()

export const MOTIFS: Record<string, (p: P) => React.ReactElement> = {
  bloom: ({ fg }) => <polygon fill={fg} points={BLOOM} />,
  star: ({ fg }) => <polygon fill={fg} points={star(5, 46, 19)} />,
  burst: ({ fg }) => <polygon fill={fg} points={star(10, 48, 22)} />,
  eye: ({ fg, bg }) => (
    <g>
      <path fill={fg} d="M2 50 Q50 0 98 50 Q50 100 2 50Z" />
      <circle cx="50" cy="50" r="22" fill={bg} />
      <circle cx="50" cy="50" r="11" fill={fg} />
    </g>
  ),
  ring: ({ fg, bg }) => (
    <g>
      <circle cx="50" cy="50" r="46" fill={fg} />
      <circle cx="50" cy="50" r="24" fill={bg} />
    </g>
  ),
  plus: ({ fg }) => <path fill={fg} d="M38 6h24v32h32v24H62v32H38V62H6V38h32z" />,
  arrows: ({ fg }) => (
    <g fill={fg}>
      <path d="M4 44 L26 14 L48 44 H36 V70 H16 V44Z" />
      <path d="M52 44 L74 14 L96 44 H84 V70 H64 V44Z" />
      <rect x="6" y="78" width="88" height="14" />
    </g>
  ),
  flower: ({ fg, bg }) => (
    <g>
      <g fill={fg}>
        <circle cx="50" cy="26" r="24" />
        <circle cx="50" cy="74" r="24" />
        <circle cx="26" cy="50" r="24" />
        <circle cx="74" cy="50" r="24" />
      </g>
      <circle cx="50" cy="50" r="8" fill={bg} />
    </g>
  ),
  dots: ({ fg }) => (
    <g fill={fg}>
      {[22, 50, 78].flatMap((x) => [22, 50, 78].map((y) => <circle key={`${x}${y}`} cx={x} cy={y} r="10" />))}
    </g>
  ),
  checker: ({ fg }) => (
    <g fill={fg}>
      {[0, 1, 2, 3].flatMap((i) =>
        [0, 1, 2, 3].map((j) => ((i + j) % 2 === 0 ? <rect key={`${i}${j}`} x={i * 25} y={j * 25} width="25" height="25" /> : null)),
      )}
    </g>
  ),
  stripes: ({ fg }) => (
    <g fill={fg}>
      {[0, 1, 2, 3, 4].map((i) => <rect key={i} x="0" y={i * 20 + 3} width="100" height="10" />)}
    </g>
  ),
  moon: ({ fg }) => <path fill={fg} d="M6 54 A44 44 0 0 1 94 54 Z M20 66h60v8H20zM30 82h40v8H30z" />,
  heart: ({ fg }) => <path fill={fg} d="M50 90 L10 48 A22 22 0 0 1 50 18 A22 22 0 0 1 90 48 Z" />,
}

export const MOTIF_NAMES = Object.keys(MOTIFS)

export function Motif({ name, fg, bg }: { name: string; fg: string; bg: string }) {
  const M = MOTIFS[name]
  if (!M) return null
  return (
    <svg viewBox="0 0 100 100" className="motif" aria-hidden>
      <M fg={fg} bg={bg} />
    </svg>
  )
}
