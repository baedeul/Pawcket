// Domain: 루틴 슬롯 계산 (Design §3.2 routine_logs.slot_date/slot_key)
// 규칙: slot_date는 보호자 가구의 타임존 기준 날짜.
// per_time 루틴은 "현재 시각 이전의 마지막 슬롯"에 귀속, 첫 슬롯 이전이면 첫 슬롯(조기 완료 허용).

export type SlotScheme = 'daily' | 'per_time';

export interface SlotRef {
  slotDate: string; // YYYY-MM-DD (해당 타임존 기준)
  slotKey: string; // 'daily' | 'per_time:HH:mm'
}

/** 주어진 타임존의 로컬 날짜(YYYY-MM-DD)와 시각(HH:mm)을 구한다. */
export function localDateTime(now: Date, timeZone: string): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  // hourCycle 구현에 따라 24:xx가 나올 수 있어 정규화
  const hour = get('hour') === '24' ? '00' : get('hour');
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${hour}:${get('minute')}`,
  };
}

export function slotFor(
  scheme: SlotScheme,
  slots: readonly string[] | null,
  now: Date,
  timeZone: string,
): SlotRef {
  const { date, time } = localDateTime(now, timeZone);
  if (scheme === 'daily') {
    return { slotDate: date, slotKey: 'daily' };
  }
  if (!slots || slots.length === 0) {
    throw new Error('per_time routine requires slots');
  }
  const sorted = [...slots].sort();
  let current = sorted[0]!;
  for (const s of sorted) {
    if (s <= time) current = s;
  }
  return { slotDate: date, slotKey: `per_time:${current}` };
}
