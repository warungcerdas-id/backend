import type { ExpInfo, ExpStatus } from '../types/index.js';

export function calculateExpInfo(
  expiredDateStr: string | null | undefined,
  expDays = 30
): ExpInfo {
  if (!expiredDateStr) {
    return {
      days_until_exp: null,
      exp_status: 'unrecorded',
    };
  }

  const todayStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
  }).format(new Date());

  const todayUtc = Date.parse(`${todayStr}T00:00:00Z`);
  const expUtc = Date.parse(`${expiredDateStr}T00:00:00Z`);
  const daysUntilExp = Math.round((expUtc - todayUtc) / 86400000);

  let expStatus: ExpStatus = 'safe';
  if (daysUntilExp < 0) {
    expStatus = 'expired';
  } else if (daysUntilExp <= expDays) {
    expStatus = 'near_exp';
  }

  return {
    days_until_exp: daysUntilExp,
    exp_status: expStatus,
  };
}