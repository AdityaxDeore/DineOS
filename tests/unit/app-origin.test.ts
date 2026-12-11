import { afterEach, describe, expect, it } from 'vitest';
import { getAppOrigin } from '@/lib/http/origin';

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe('getAppOrigin', () => {
  it('prefers explicit non-localhost NEXT_PUBLIC_APP_URL', () => {
    process.env.NEXT_PUBLIC_APP_URL = 'https://app.restroos.in/';
    const req = new Request('http://localhost:3000/api/staff');
    expect(getAppOrigin(req)).toBe('https://app.restroos.in');
  });

  it('ignores stale localhost NEXT_PUBLIC_APP_URL when accessed via deployed domain or LAN IP', () => {
    process.env.NEXT_PUBLIC_APP_URL = 'http://localhost:3000';
    const deployedReq = new Request('http://localhost:3000/api/staff', {
      headers: {
        'x-forwarded-host': 'restro-os.vercel.app',
        'x-forwarded-proto': 'https',
      },
    });
    expect(getAppOrigin(deployedReq)).toBe('https://restro-os.vercel.app');

    const lanReq = new Request('http://192.168.1.42:3000/api/staff', {
      headers: { host: '192.168.1.42:3000' },
    });
    expect(getAppOrigin(lanReq)).toBe('http://192.168.1.42:3000');
  });

  it('falls back to VERCEL_PROJECT_PRODUCTION_URL when request origin is localhost', () => {
    process.env.NEXT_PUBLIC_APP_URL = 'http://localhost:3000';
    process.env.VERCEL_PROJECT_PRODUCTION_URL = 'restro-os-prod.vercel.app';
    const req = new Request('http://localhost:3000/api/staff');
    expect(getAppOrigin(req)).toBe('https://restro-os-prod.vercel.app');
  });

  it('returns localhost when genuinely running locally with no public URL', () => {
    process.env.NEXT_PUBLIC_APP_URL = 'http://localhost:3000';
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    delete process.env.VERCEL_URL;
    const req = new Request('http://localhost:3000/api/staff');
    expect(getAppOrigin(req)).toBe('http://localhost:3000');
  });
});
