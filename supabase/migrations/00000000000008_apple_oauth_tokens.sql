-- Pawcket migration 0008: Apple provider refresh token 저장소 (Act-4)
-- 용도: 계정 삭제 시 Apple token revoke (PRD 24.3, Apple 심사 요건)
-- 쓰기 경로: 네이티브 Apple 로그인 구현 시 authorization code 교환 후 EF가 저장 (service role)
-- 클라이언트 접근: 전면 차단 (RLS ON + 정책 없음 = service role만)
create table public.apple_oauth_tokens (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  refresh_token text not null,
  updated_at    timestamptz not null default now()
);

alter table public.apple_oauth_tokens enable row level security;
-- 정책 의도적으로 없음 — anon/authenticated 접근 전면 거부
