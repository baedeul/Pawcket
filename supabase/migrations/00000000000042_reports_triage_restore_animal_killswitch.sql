-- 0042: tg_reports_triage — 0039가 지운 길동물 T1 킬스위치 복원 (2026-09-20, Check v2.9.0 G1)
--
-- 0039는 status/resolved_at 강제(#32)를 넣으며 트리거 본문을 **0003** 기준으로 다시 썼다.
-- 그 사이 0027이 같은 함수에 추가한 `community_animal → suspended` 분기(PRD §17.1 — T1 신고
-- 접수 즉시 위치·동네 라벨 마스킹, 돌봄 로그 비공개)가 조용히 사라졌다. pgTAP 18 ㉑~㉓이
-- 정확히 이 동작을 고정하고 있었지만 전체 회귀가 돌지 않아 잡히지 않았다.
-- 규약: 함수를 재정의할 때는 반드시 **마지막 마이그레이션의 본문**에서 시작한다
-- (`grep -n "function public.<name>" supabase/migrations/*.sql`로 최신본 확인).
-- 아래는 0027 본문 + 0039의 서버 소유 강제를 합친 것이다.
create or replace function public.tg_reports_triage() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- 0039(#32): 클라가 무엇을 보내든 새 신고는 열린 상태로 시작한다
  new.status := 'open';
  new.resolved_at := null;
  new.created_at := now();

  new.tier := report_tier_for(new.reason_code);
  new.sla_due_at := now() + case new.tier
    when 'T1' then interval '1 hour'
    when 'T2' then interval '24 hours'
    else interval '72 hours' end;

  if new.tier = 'T1' then
    if new.target_type = 'post' then
      update posts set status = 'hidden_pending'
      where id = new.target_id and status = 'published';
    elsif new.target_type = 'comment' then
      update comments set status = 'hidden_pending'
      where id = new.target_id and status = 'published';
    elsif new.target_type = 'community_animal' then
      -- 0027: 위치 접근 즉시 동결 (게이트 3 예약 훅의 실현)
      update community_animals set status = 'suspended'
      where id = new.target_id and status in ('active','inactive');
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.tg_reports_triage() from public, anon, authenticated;
