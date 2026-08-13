-- Pawcket migration 0021: 공식 계정 시드 게시물 — Act-1 (🔴#3 콜드스타트)
-- PRD v2.0 §7.1·§27.1·§30 — "팔로잉 0마리여도 For You는 빈 화면이 아니다"
--
-- actor_user_id는 null(운영 계정 미연결 상태의 시드 — "탈퇴한 사용자" 표기 규약과 동일 경로,
-- 차단 필터에도 걸리지 않는다). featured=true라 For You 부스트를 받는다.
-- 이미지 자산은 운영이 media-ingest로 올린 뒤 post_media를 연결한다 — 텍스트 카드로 시작.
-- 멱등: 고정 id로 on conflict do nothing.

insert into public.posts (id, actor_user_id, author_pet_id, body, kind, featured)
select v.id::uuid, null, p.id, v.body, 'photo', true
from (values
  ('c0000000-0000-0000-0000-000000000001', 'pawcket_daily',
   '🐾 Pawcket에 오신 걸 환영해요! 오늘 탭에서 우리 아이의 첫 미션을 완료하면 XP가 쌓이기 시작해요.'),
  ('c0000000-0000-0000-0000-000000000002', 'pawcket_daily',
   '💡 오늘의 팁: 강아지 양치는 하루 한 번, 이빨 안쪽까지! 미션으로 만들어두면 잊지 않아요.'),
  ('c0000000-0000-0000-0000-000000000003', 'pawcket_challenge',
   '🏆 #7일산책챌린지가 열렸어요! 발견 탭에서 참가하고, 산책 인증으로 XP와 배지를 받아보세요.'),
  ('c0000000-0000-0000-0000-000000000004', 'pawcket_stories',
   '❤️ 모든 동물에게는 이야기가 있어요. 여러분의 아이 이야기를 프로필 타임라인에 남겨주세요.'),
  ('c0000000-0000-0000-0000-000000000005', 'pawcket_daily',
   '🐱 고양이 화장실 정리는 하루 두 번이 적당해요. 오늘의 미션에서 체크해 보세요!'),
  ('c0000000-0000-0000-0000-000000000006', 'pawcket_challenge',
   '👋 새 친구를 찾고 있나요? 발견 탭에서 우리 동네 강아지·고양이들을 만나보세요.')
) as v(id, handle, body)
join public.pets p on p.handle = v.handle::extensions.citext and p.is_official
on conflict (id) do nothing;
