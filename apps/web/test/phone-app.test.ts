import { describe, expect, it } from 'vitest';
import manifest from '../app/manifest';
import { currentPhoneTab, phoneTabs } from '../lib/phone-tabs';
import { config } from '../proxy';

const nav = (...hrefs: string[]) => [{ links: hrefs.map((href) => ({ href })) }];

describe('phone tab bar', () => {
  it('shows Home, Attendance, Check in and Me to people who clock in', () => {
    const tabs = phoneTabs([...nav('/'), ...nav('/check-in', '/attendance'), ...nav('/hr/employees')]);
    expect(tabs.map((t) => t.key)).toEqual(['home', 'attendance', 'checkin', 'me']);
    expect(tabs.find((t) => t.key === 'checkin')?.href).toBe('/check-in');
  });

  it('leaves out Attendance and Check in without the clock-in permission', () => {
    expect(phoneTabs(nav('/', '/settings/users')).map((t) => t.key)).toEqual(['home', 'me']);
  });

  it('marks the tab of the current page', () => {
    expect(currentPhoneTab('/')).toBe('home');
    expect(currentPhoneTab('/attendance')).toBe('attendance');
    expect(currentPhoneTab('/check-in')).toBe('checkin');
    expect(currentPhoneTab('/profile/card')).toBe('me');
    expect(currentPhoneTab('/hr/attendance')).toBeNull();
    expect(currentPhoneTab('/attendance-report')).toBeNull();
  });
});

describe('installable app', () => {
  it('describes a standalone app with normal and maskable icons', () => {
    const m = manifest();
    expect(m).toMatchObject({ name: 'A1 360', start_url: '/', display: 'standalone', theme_color: '#140F39' });
    expect(m.icons?.map((i) => `${i.sizes} ${i.purpose}`)).toEqual(['192x192 any', '512x512 any', '512x512 maskable']);
  });

  it('lets the manifest, service worker, offline page and icons load without signing in, but not pages', () => {
    const [pattern] = config.matcher;
    const guarded = (path: string) => new RegExp(`^${pattern}$`).test(path);
    for (const path of ['/manifest.webmanifest', '/sw.js', '/offline.html', '/icons/icon-192.png', '/api/v1/me', '/_next/static/x.js']) {
      expect(guarded(path), path).toBe(false);
    }
    for (const path of ['/', '/profile', '/hr/employees/12', '/check-in']) {
      expect(guarded(path), path).toBe(true);
    }
  });
});
