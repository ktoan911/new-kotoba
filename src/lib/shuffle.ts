/** A shuffled copy (Fisher-Yates); `rng` returns a number in [0, 1), `Math.random` by default. */
export function shuffle<T>(xs: T[], rng: () => number = Math.random): T[] {
  const out = [...xs]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}
