/** Park–Miller LCG. Same seed always replays the same sketch. */
export function makeRng(seed: number) {
  let s = (seed % 2147483647) || 1
  if (s < 0) s += 2147483646
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}
