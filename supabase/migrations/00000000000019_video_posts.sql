-- Pawcket migration 0019: 숏폼 (사용자 업로드 영상) — Animal SNS 전환 P6
-- Design v2.0 §3.2, PRD v2.0 §7.3·§12.2
--
-- 영상 쓰기는 video-ingest EF(service role)만 — 기존 "INSERT 정책 없음" 버킷 패턴 유지.
-- 파이프라인: 클라 재인코딩(720p H.264 ≤60s — 메타데이터 소거) + 서버 위치 atom 강제 검증.

alter table public.post_media
  add column media_type       text not null default 'image' check (media_type in ('image','video')),
  add column duration_seconds numeric(5,1) check (duration_seconds is null or duration_seconds > 0),
  add column poster_path      text;   -- 목록 썸네일 (video-ingest가 생성)

-- posts.kind에 'short' 추가 (0003 check 재작성)
alter table public.posts drop constraint posts_kind_check;
alter table public.posts add constraint posts_kind_check
  check (kind in ('photo','routine_proof','short'));

-- rate limit 액션은 check_rate_limit 호출부(EF)가 정의한다: 'video_ingest' 5건/시간
