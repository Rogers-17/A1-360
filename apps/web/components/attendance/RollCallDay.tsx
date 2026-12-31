'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/ui/Icon';

const shift = (day: string, by: number) => new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);

/**
 * The roll-call's day (Rogers, 31 Dec 2026, as in SmartSchool): the day
 * before, a date to choose, and the day after (not past today). The other
 * filters stay as they are.
 */
export function RollCallDay({ date, today, query }: { date: string; today: string; query: string }) {
  const router = useRouter();
  const go = (day: string) => {
    const params = new URLSearchParams(query);
    if (day === today) params.delete('date');
    else params.set('date', day);
    const qs = params.toString();
    return `/hr/attendance${qs ? `?${qs}` : ''}`;
  };
  const next = shift(date, 1);
  return (
    <div className="flex items-center gap-1.5" role="group" aria-label="Day">
      <Link href={go(shift(date, -1))} className="btn btn-outline btn-icon" aria-label="The day before" scroll={false}>
        <Icon name="back" />
      </Link>
      <input
        type="date"
        className="input w-auto!"
        aria-label="Choose the day"
        value={date}
        max={today}
        onChange={(e) => {
          if (e.target.value && e.target.value <= today) router.push(go(e.target.value), { scroll: false });
        }}
      />
      {next <= today ? (
        <Link href={go(next)} className="btn btn-outline btn-icon" aria-label="The day after" scroll={false}>
          <Icon name="chevron" />
        </Link>
      ) : (
        <button type="button" className="btn btn-outline btn-icon" aria-label="The day after" disabled>
          <Icon name="chevron" />
        </button>
      )}
      {date !== today && (
        <Link href={go(today)} className="btn btn-ghost btn-sm" scroll={false}>
          Today
        </Link>
      )}
    </div>
  );
}
