// The prover's reference string, served by this site.
//
// Left alone, the prover downloads about 20 MB of public parameters from Aztec's servers the
// first time it runs. Shroud ships the 4 MB its own circuits need (see sdk/scripts/fetch-crs.ts),
// so proving needs nothing from a third party and still works where outside requests are blocked.
import { useReferenceString } from '@sdk/prover.ts';

async function file(name: string): Promise<Uint8Array> {
  const response = await fetch(import.meta.env.BASE_URL + 'crs/' + name);
  if (!response.ok) throw new Error('Could not load the proving parameters (' + name + ', HTTP ' + response.status + ').');
  return new Uint8Array(await response.arrayBuffer());
}

/** Point the prover at this site's copy. `points` trims it, for testing how many are needed. */
export function useOwnReferenceString(points?: number): void {
  useReferenceString(async () => {
    const [g1, g2] = await Promise.all([file('g1.dat'), file('g2.dat')]);
    return { g1: points ? g1.slice(0, points * 64) : g1, g2 };
  });
}
