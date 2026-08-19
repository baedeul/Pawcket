import { describe, expect, it } from 'vitest';

import { parseDeepLink } from '../deep-link';

const ID = '3fa85f64-5717-4562-b3fc-2c963f66afa6';

describe('parseDeepLink — 공유 URL 규약', () => {
  it('게시물 공유 링크를 해석한다 (feed-service가 만드는 형태)', () => {
    expect(parseDeepLink(`https://pawcketapp.com/p/${ID}`)).toEqual({ kind: 'post', postId: ID });
  });

  it('프로필 공유 링크를 해석한다 (invite-service가 만드는 형태)', () => {
    expect(parseDeepLink('https://pawcketapp.com/@choco')).toEqual({
      kind: 'profile',
      handle: 'choco',
    });
  });

  it('www 호스트도 같게 다룬다 — AASA·intentFilters가 둘 다 선언한다', () => {
    expect(parseDeepLink(`https://www.pawcketapp.com/p/${ID}`)).toEqual({
      kind: 'post',
      postId: ID,
    });
  });

  it('초대 쿼리가 붙어도 프로필로 해석한다 (초대 링크는 /@handle?invite=CODE다)', () => {
    expect(parseDeepLink('https://pawcketapp.com/@choco?invite=ABC123')).toEqual({
      kind: 'profile',
      handle: 'choco',
    });
  });

  it('커스텀 스킴도 받는다 — 스킴 링크는 호스트 자리에 경로가 온다', () => {
    expect(parseDeepLink(`pawcket://p/${ID}`)).toEqual({ kind: 'post', postId: ID });
    expect(parseDeepLink('pawcket://@choco')).toEqual({ kind: 'profile', handle: 'choco' });
  });

  it('끝 슬래시를 무시한다', () => {
    expect(parseDeepLink(`https://pawcketapp.com/p/${ID}/`)).toEqual({ kind: 'post', postId: ID });
  });

  it('대문자 핸들·ID를 소문자로 정규화한다 — 조회 키가 소문자다', () => {
    expect(parseDeepLink('https://pawcketapp.com/@ChoCo')).toEqual({
      kind: 'profile',
      handle: 'choco',
    });
  });

  it('규약 밖 경로는 null이다 — 랜딩 페이지를 앱이 가로채면 안 된다', () => {
    expect(parseDeepLink('https://pawcketapp.com/')).toBeNull();
    expect(parseDeepLink('https://pawcketapp.com/legal/privacy')).toBeNull();
    expect(parseDeepLink('https://pawcketapp.com/p/not-a-uuid')).toBeNull();
    expect(parseDeepLink('https://pawcketapp.com/@ab')).toBeNull(); // 핸들 최소 3자
  });

  it('빈 값에도 터지지 않는다 — 콜드 스타트의 getInitialURL은 null을 준다', () => {
    expect(parseDeepLink(null)).toBeNull();
    expect(parseDeepLink(undefined)).toBeNull();
    expect(parseDeepLink('')).toBeNull();
    expect(parseDeepLink('not a url')).toBeNull();
  });
});
