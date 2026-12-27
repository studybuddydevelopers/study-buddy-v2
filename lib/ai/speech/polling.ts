// Stay responsive during bursts. A quiet worker stays warm and checks at least
// once per second, excluding the time spent executing the query itself.
export function queueWaitMs(emptyClaims: number) {
  return emptyClaims <= 10 ? 300 : emptyClaims <= 30 ? 600 : 1_000;
}

export function frameWaitMs(hasAudio: boolean, emptyReads: number) {
  if (hasAudio || emptyReads > 20) return 500;
  return emptyReads <= 10 ? 150 : 300;
}
