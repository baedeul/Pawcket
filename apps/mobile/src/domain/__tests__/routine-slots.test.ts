import { describe, expect, it } from 'vitest';
import { localDateTime, slotFor } from '../routine-slots';

// 2026-08-06 23:30 UTC = 서울 2026-08-07 08:30
const utc = (h: number, m = 0) => new Date(Date.UTC(2026, 7, 6, h, m));

describe('localDateTime — 타임존 날짜 경계 (Design §3.2 slot_date)', () => {
  it('서울 기준 자정 넘김을 올바르게 계산한다', () => {
    expect(localDateTime(utc(14, 0), 'Asia/Seoul')).toEqual({ date: '2026-08-06', time: '23:00' });
    expect(localDateTime(utc(15, 30), 'Asia/Seoul')).toEqual({ date: '2026-08-07', time: '00:30' });
  });
});

describe('slotFor', () => {
  it('daily 루틴은 slot_key=daily', () => {
    expect(slotFor('daily', null, utc(3), 'Asia/Seoul')).toEqual({
      slotDate: '2026-08-06',
      slotKey: 'daily',
    });
  });

  it('per_time: 현재 시각 이전의 마지막 슬롯에 귀속', () => {
    // 서울 12:00 (UTC 03:00) → 08:00 슬롯
    expect(slotFor('per_time', ['08:00', '19:00'], utc(3), 'Asia/Seoul').slotKey).toBe(
      'per_time:08:00',
    );
    // 서울 20:00 (UTC 11:00) → 19:00 슬롯
    expect(slotFor('per_time', ['08:00', '19:00'], utc(11), 'Asia/Seoul').slotKey).toBe(
      'per_time:19:00',
    );
  });

  it('per_time: 첫 슬롯 이전이면 첫 슬롯 (조기 완료 허용)', () => {
    // 서울 06:00 (UTC 전날 21:00)
    const early = new Date(Date.UTC(2026, 7, 5, 21));
    expect(slotFor('per_time', ['08:00', '19:00'], early, 'Asia/Seoul')).toEqual({
      slotDate: '2026-08-06',
      slotKey: 'per_time:08:00',
    });
  });

  it('per_time인데 슬롯이 없으면 오류', () => {
    expect(() => slotFor('per_time', [], utc(3), 'Asia/Seoul')).toThrow();
  });
});
