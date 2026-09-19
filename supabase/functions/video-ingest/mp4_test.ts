// deno test supabase/functions/video-ingest/mp4_test.ts
import { findLocationMetadata, inspectMp4, isMp4, readBoxes } from './mp4.ts';

function u32(n: number): number[] {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}
function box(type: string, payload: number[]): number[] {
  return [...u32(8 + payload.length), ...type.split('').map((c) => c.charCodeAt(0)), ...payload];
}
function mvhd0(timescale: number, duration: number): number[] {
  return box('mvhd', [0, 0, 0, 0, ...u32(0), ...u32(0), ...u32(timescale), ...u32(duration), ...new Array(80).fill(0)]);
}
function hdlr(handler: string): number[] {
  return box('hdlr', [0, 0, 0, 0, 0, 0, 0, 0, ...handler.split('').map((c) => c.charCodeAt(0)), 0, 0, 0, 0]);
}
function trak(handler: string): number[] {
  return box('trak', box('mdia', hdlr(handler)));
}
const ftyp = box('ftyp', [0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0]);
const mdat = box('mdat', [1, 2, 3, 4]);

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}
function eq<T>(a: T, b: T, msg: string) {
  if (a !== b) throw new Error(`${msg}: ${String(a)} !== ${String(b)}`);
}

Deno.test('정상 파일: moov/mvhd 길이 + vide 트랙', () => {
  const buf = Uint8Array.from([...ftyp, ...box('moov', [...mvhd0(1000, 45_000), ...trak('vide'), ...trak('soun')]), ...mdat]);
  assert(isMp4(buf), 'isMp4');
  const info = inspectMp4(buf);
  eq(info.hasMoov, true, 'hasMoov');
  eq(info.hasMdat, true, 'hasMdat');
  eq(info.hasVideoTrack, true, 'hasVideoTrack');
  eq(info.durationSeconds, 45, 'duration');
});

Deno.test('오디오 트랙만 있으면 hasVideoTrack=false', () => {
  const buf = Uint8Array.from([...ftyp, ...box('moov', [...mvhd0(1000, 10_000), ...trak('soun')]), ...mdat]);
  eq(inspectMp4(buf).hasVideoTrack, false, 'audio only');
});

Deno.test("mdat 안의 'mvhd' 문자열은 무시한다 (옛 파서의 첫 부분열 매칭 결함)", () => {
  const fake = box('mdat', [...'mvhd'.split('').map((c) => c.charCodeAt(0)), 0, 0, 0, 0, ...u32(0), ...u32(0), ...u32(1), ...u32(1)]);
  const buf = Uint8Array.from([...ftyp, ...fake, ...box('moov', [...mvhd0(1000, 30_000), ...trak('vide')])]);
  eq(inspectMp4(buf).durationSeconds, 30, 'moov의 mvhd만 읽는다');
});

Deno.test('moov 없음 → 길이 null, ftyp만 있는 껍데기는 통과 못 함', () => {
  const buf = Uint8Array.from([...ftyp, ...mdat]);
  const info = inspectMp4(buf);
  eq(info.hasMoov, false, 'hasMoov');
  eq(info.durationSeconds, null, 'duration');
});

Deno.test('ftyp이 첫 박스가 아니면 MP4가 아니다', () => {
  const buf = Uint8Array.from([...mdat, ...ftyp]);
  eq(isMp4(buf), false, 'isMp4');
});

Deno.test('경계를 넘는 박스 크기는 그 자리에서 멈춘다 (예외 없음)', () => {
  const broken = [...u32(9999), ...'moov'.split('').map((c) => c.charCodeAt(0)), 0, 0];
  const buf = Uint8Array.from([...ftyp, ...broken]);
  eq(readBoxes(buf, 0, buf.byteLength).length, 1, 'ftyp만 읽힌다');
  eq(inspectMp4(buf).hasMoov, false, 'moov 미인식');
});

Deno.test('64bit largesize 박스와 mvhd v1', () => {
  const mvhd1 = box('mvhd', [1, 0, 0, 0, ...new Array(16).fill(0), ...u32(600), ...u32(0), ...u32(36_000), ...new Array(80).fill(0)]);
  const moovPayload = [...mvhd1, ...trak('vide')];
  const large = [...u32(1), ...'moov'.split('').map((c) => c.charCodeAt(0)), ...u32(0), ...u32(16 + moovPayload.length), ...moovPayload];
  const buf = Uint8Array.from([...ftyp, ...large]);
  const info = inspectMp4(buf);
  eq(info.hasVideoTrack, true, 'vide');
  eq(info.durationSeconds, 60, 'v1 duration');
});

const cleanMp4 = () => [...ftyp, ...box('moov', [...mvhd0(1000, 10_000), ...trak('vide')]), ...mdat];

Deno.test('위치 메타 없음 → null', () => {
  eq(findLocationMetadata(Uint8Array.from(cleanMp4())), null, 'clean');
});

Deno.test("XMP GPSLatitude가 uuid 박스 안에 있으면 거부 사유 'xmp/exif gps'", () => {
  const xmp = box('uuid', [...'<x:xmpmeta><rdf:Description exif:GPSLatitude="37,33.6N"/></x:xmpmeta>'.split('').map((c) => c.charCodeAt(0))]);
  const buf = Uint8Array.from([...cleanMp4(), ...xmp]);
  eq(findLocationMetadata(buf), 'xmp/exif gps', 'xmp');
});

Deno.test("3GPP loci 박스가 moov/udta에 있으면 거부 사유 '3gpp loci box'", () => {
  const loci = box('loci', [0, 0, 0, 0, 0x15, 0xc7, 0, 0, 0, 0, 0, 0, 0, 0]);
  const buf = Uint8Array.from([...ftyp, ...box('moov', [...mvhd0(1000, 10_000), ...trak('vide'), ...box('udta', loci)]), ...mdat]);
  eq(findLocationMetadata(buf), '3gpp loci box', 'loci');
});

Deno.test("mdat 안의 'loci' 문자열('velocity')은 박스가 아니므로 통과", () => {
  const text = box('mdat', [...'high velocity clip'.split('').map((c) => c.charCodeAt(0))]);
  const buf = Uint8Array.from([...ftyp, ...box('moov', [...mvhd0(1000, 10_000), ...trak('vide')]), ...text]);
  eq(findLocationMetadata(buf), null, 'no false positive');
});

Deno.test("©xyz atom은 어디에 있든 거부 사유 'xyz atom'", () => {
  const buf = Uint8Array.from([...cleanMp4(), 0xa9, 0x78, 0x79, 0x7a, 0, 0]);
  eq(findLocationMetadata(buf), 'xyz atom', 'xyz');
});
