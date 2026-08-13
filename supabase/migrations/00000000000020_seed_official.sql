-- Pawcket migration 0020: 공식 계정·초기 챌린지 시드 — Animal SNS 전환 P5/P7
-- Design v2.0 §3.2, PRD v2.0 §7.1·§27.1 (콜드스타트 — 빈 For You 금지)
--
-- 공식 펫은 guardian 없이 생성한다 — 게시는 운영 스크립트(service role, RLS 우회)만 가능하고
-- 클라이언트 RLS로는 어떤 사용자도 이 프로필로 행동할 수 없다.
-- 배지 시드는 0016에 있다. 챌린지는 draft로 시드하고 출시 시 운영이 active로 전환한다.

insert into public.pets (name, species, handle, bio, is_official) values
  ('Pawcket Daily',     'dog', 'pawcket_daily',     '오늘의 강아지·고양이, 매일 만나요', true),
  ('Pawcket Stories',   'cat', 'pawcket_stories',   '구조와 입양, 따뜻한 이야기들',      true),
  ('Pawcket Challenge', 'dog', 'pawcket_challenge', '함께하는 미션과 챌린지',            true)
on conflict (handle) do nothing;

insert into public.challenges (slug, title, description, starts_at, ends_at, status, join_xp, complete_xp, badge_code)
values (
  'walk-7days',
  '#7일산책챌린지',
  '7일 동안 매일 산책 미션을 완료하고 인증해 보세요. 완주하면 배지와 XP를 드려요!',
  now(),
  now() + interval '30 days',
  'draft',   -- 출시 시 운영이 active 전환 (PRD §27.1 출시 판정 조건)
  10,
  50,
  'challenge_finisher'
)
on conflict (slug) do nothing;
