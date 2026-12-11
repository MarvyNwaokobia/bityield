import { NextResponse } from 'next/server';
import { fetchRouterCalls, summarizeRouterCalls, type HiroGet } from '@/lib/stacks/analytics';
import { hiroFetch } from '@/lib/stacks/hiro-server';
import { HIRO_API_URL, YIELD_ROUTER, toContractId } from '@/lib/stacks/network';

const serverGet: HiroGet = async (path, immutable) => {
  const res = await hiroFetch(`${HIRO_API_URL}${path}`, { cache: immutable ? 'force-cache' : 'no-store' });
  if (!res.ok) throw new Error(`Hiro read failed: ${res.status}`);
  return res.json();
};

/** Public router activity for the landing and proof pages, cached at the edge for a minute. */
export async function GET() {
  try {
    const calls = YIELD_ROUTER ? await fetchRouterCalls(toContractId(YIELD_ROUTER), 50, serverGet) : [];
    return NextResponse.json(summarizeRouterCalls(calls), {
      headers: { 'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=600' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load router activity.';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
