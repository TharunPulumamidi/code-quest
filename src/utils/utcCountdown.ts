import { useEffect, useState } from 'react';

export interface UtcResetCountdown {
  totalMs: number;
  hours: number;
  minutes: number;
  seconds: number;
  formatted: string;
}

/**
 * Computes the remaining time until the next authoritative 00:00:00 UTC reset.
 */
export function getTimeUntilNextUtcMidnight(now: Date = new Date()): UtcResetCountdown {
  const nextMidnightUtcMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0,
    0
  );
  const totalMs = Math.max(0, nextMidnightUtcMs - now.getTime());
  const totalSec = Math.floor(totalMs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  return {
    totalMs,
    hours,
    minutes,
    seconds,
    formatted: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`,
  };
}

export function useUtcResetCountdown(): UtcResetCountdown {
  const [countdown, setCountdown] = useState<UtcResetCountdown>(() =>
    getTimeUntilNextUtcMidnight()
  );

  useEffect(() => {
    setCountdown(getTimeUntilNextUtcMidnight());
    const timer = window.setInterval(() => {
      setCountdown(getTimeUntilNextUtcMidnight());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return countdown;
}

export interface UtcWeekCountdown {
  totalMs: number;
  days: number;
  hours: number;
  minutes: number;
  formatted: string;
}

/**
 * Computes remaining time until next Monday 00:00:00 UTC.
 */
export function getTimeUntilNextUtcWeekReset(
  now: Date = new Date()
): UtcWeekCountdown {
  const utcDay = now.getUTCDay(); // 0=Sun..6=Sat
  const daysSinceMonday = (utcDay + 6) % 7;
  const daysUntilNextMonday = 7 - daysSinceMonday;
  const nextMondayUtcMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + daysUntilNextMonday,
    0,
    0,
    0,
    0
  );
  const totalMs = Math.max(0, nextMondayUtcMs - now.getTime());
  const totalMinutes = Math.floor(totalMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  return {
    totalMs,
    days,
    hours,
    minutes,
    formatted: `${days}d ${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m`,
  };
}

