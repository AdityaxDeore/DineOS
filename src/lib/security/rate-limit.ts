import 'server-only';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
}

interface BucketEntry {
  timestamps: number[];
}

const MAX_BUCKETS = 5000;
const memoryStore = new Map<string, BucketEntry>();

function pruneMemoryStore(now: number, windowMs: number) {
  if (memoryStore.size <= MAX_BUCKETS) return;
  for (const [k, entry] of memoryStore.entries()) {
    const valid = entry.timestamps.filter((t) => now - t < windowMs);
    if (valid.length === 0) {
      memoryStore.delete(k);
    } else {
      entry.timestamps = valid;
    }
    if (memoryStore.size <= MAX_BUCKETS * 0.8) break;
  }
}

async function checkUpstashRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;

  try {
    const res = await fetch(`${url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', `rl:${key}`],
        ['EXPIRE', `rl:${key}`, windowSeconds, 'NX'],
        ['TTL', `rl:${key}`],
      ]),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = (await res.json()) as Array<{ result?: number }>;
    const count = Number(json[0]?.result ?? 1);
    const ttl = Math.max(1, Number(json[2]?.result ?? windowSeconds));
    return {
      allowed: count <= limit,
      remaining: Math.max(0, limit - count),
      resetAtMs: Date.now() + ttl * 1000,
    };
  } catch {
    return null;
  }
}

export async function checkRateLimit(
  key: string,
  options: { limit: number; windowSeconds: number }
): Promise<RateLimitResult> {
  const upstash = await checkUpstashRateLimit(key, options.limit, options.windowSeconds);
  if (upstash) return upstash;

  const now = Date.now();
  const windowMs = options.windowSeconds * 1000;
  pruneMemoryStore(now, windowMs);

  const existing = memoryStore.get(key) ?? { timestamps: [] };
  const recent = existing.timestamps.filter((t) => now - t < windowMs);

  if (recent.length >= options.limit) {
    const oldest = recent[0] ?? now;
    memoryStore.set(key, { timestamps: recent });
    return {
      allowed: false,
      remaining: 0,
      resetAtMs: oldest + windowMs,
    };
  }

  recent.push(now);
  memoryStore.set(key, { timestamps: recent });
  return {
    allowed: true,
    remaining: Math.max(0, options.limit - recent.length),
    resetAtMs: now + windowMs,
  };
}
