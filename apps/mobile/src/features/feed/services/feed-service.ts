// Application: 피드·게시물·신고·차단 서비스 (Design v2.0 §3.2 0015·§5, PRD v2.0 §7.1·17장)
// v2.0: 표시 주체 pet(author_pet_id·pet_id) + 행위자(actor_user_id) 병기.
// 미디어는 media-ingest EF 경유(EXIF 소거). 좋아요는 보호자 계정당 1회(스키마 강제).
import { Share } from 'react-native';
import { supabase } from '@/lib/supabase';
import { err, ok, type Result } from '@/domain/result';
import type { ReportReason } from '@/domain/report-tiers';
import { track } from '@/services/analytics';
import { reported } from '@/services/error-reporter';
import { currentUserId } from '@/services/session';

export interface Post {
  id: string;
  actor_user_id: string | null;
  author_pet_id: string | null;
  body: string | null;
  kind: 'photo' | 'routine_proof' | 'short';
  like_count: number;
  comment_count: number;
  created_at: string;
  challenge_id: string | null;
  post_media: {
    storage_path: string;
    width: number | null;
    height: number | null;
    /** 'video'면 그리드가 <Image> 대신 재생 표식을 그린다 (0019) */
    media_type: 'image' | 'video';
    /** 영상 커버 (편집 화면에서 뽑은 프레임) — 목록·카드 첫 화면 */
    poster_path?: string | null;
  }[];
  /** 작성 펫 공개 프로필 (뷰 조인 — 펫 삭제 시 null) */
  author_pet: { handle: string; name: string; avatar_path: string | null } | null;
  /** 챌린지 인증 태그 (0017) */
  challenge: { title: string; slug: string } | null;
}

export interface Comment {
  id: string;
  actor_user_id: string | null;
  author_pet_id: string | null;
  body: string;
  created_at: string;
  author_pet: { handle: string; name: string } | null;
}

export const PAGE_SIZE = 20;
/** 댓글 한 페이지 — 최신순으로 받고 화면이 오래된 순으로 뒤집는다 (#26) */
export const COMMENTS_PAGE_SIZE = 50;

interface UploadedMedia {
  storage_path: string;
  width: number | null;
  height: number | null;
}

// author_pet 조인은 뷰 경유 임베딩 — PostgREST가 pets FK(author_pet_id)를 통해 해석한다.
// FK 힌트를 명시해 이후 posts에 pets FK가 추가돼도(챌린지 등) 모호성이 생기지 않게 한다.
const POST_SELECT =
  '*, post_media(storage_path, width, height, media_type, poster_path), author_pet:pet_public_profiles!posts_author_pet_id_fkey(handle, name, avatar_path), challenge:challenges(title, slug)';

export const feedService = {
  /**
   * For You 세그먼트 — 휴리스틱 점수 정렬 (0018 for_you_feed, security invoker라
   * 차단·상태 필터는 RLS 상속). 펫 미등록 계정도 동작한다 (개인화 없이).
   */
  // 오프셋 페이징 (0023) — 점수 정렬에는 created_at 커서가 성립하지 않는다:
  // 부스트 받은 오래된 글이 1페이지에 오면 그보다 새로운 글이 전부 걸러진다 (pgTAP 14 재현).
  // 페이지 사이 새 글 유입으로 한 건이 중복될 수 있어 화면이 id로 dedupe한다.
  async listForYou(
    activePetId: string | null,
    offset = 0,
    seenIds: string[] = [],
  ): Promise<Result<Post[]>> {
    // seenIds는 강등용이지 제외가 아니다(0036 — 미시청 우선 티어). 쿼리 생애주기 동안
    // 같은 배열을 넘겨야 offset이 밀리지 않는다 — 스냅샷 동결은 호출자(FeedScreen) 책임.
    const { data, error } = await supabase
      .rpc('for_you_feed', {
        p_pet_id: activePetId,
        p_before: null,
        p_limit: PAGE_SIZE,
        p_offset: offset,
        p_seen_ids: seenIds,
      })
      .select(POST_SELECT);
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(data as unknown as Post[]);
  },

  /**
   * 팔로잉 세그먼트 — 활성 펫이 팔로우 중인 펫들 + 운영 큐레이션(featured), 시간순 keyset.
   * 차단 필터는 RLS(actor 축)가 담당.
   */
  async listFollowing(activePetId: string | null, before?: string): Promise<Result<Post[]>> {
    let followeeIds: string[] = [];
    if (activePetId) {
      const { data: follows } = await supabase
        .from('follows')
        .select('followee_pet_id')
        .eq('follower_pet_id', activePetId);
      // 내 글도 이 구간에 포함한다 — 단일 피드(팔로잉 먼저)에서 방금 올린 내 글이
      // 추천 구간까지 스크롤해야 보이면 "게시가 사라졌다"로 읽힌다.
      followeeIds = [activePetId, ...(follows ?? []).map((f) => f.followee_pet_id)];
    }

    let query = supabase
      .from('posts')
      .select(POST_SELECT)
      .eq('status', 'published')
      .neq('kind', 'short') // 숏폼은 숏폼 탭 전용 (0022와 동일 규칙)
      .eq('subject_type', 'pet') // 길동물은 발견 탭 전용 (0026 — featured 분기로 새는 것 차단)
      .order('created_at', { ascending: false })
      .limit(PAGE_SIZE);
    if (before) query = query.lt('created_at', before);
    if (followeeIds.length > 0) {
      query = query.or(`featured.eq.true,author_pet_id.in.(${followeeIds.join(',')})`);
    } else {
      query = query.eq('featured', true); // 빈 팔로잉 화면 금지 — 큐레이션이 채운다 (PRD §7.1)
    }

    const { data, error } = await query;
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(data as unknown as Post[]);
  },

  /** 특정 펫의 타임라인 (프로필 게시물 그리드) */
  /** 게시물 하나 — universal link(`/p/{id}`)가 들어오는 유일한 통로 */
  async getPost(postId: string): Promise<Result<Post | null>> {
    const { data, error } = await supabase
      .from('posts')
      .select(POST_SELECT)
      .eq('id', postId)
      .eq('status', 'published')
      .maybeSingle();
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok((data as unknown as Post | null) ?? null);
  },

  async listPetPosts(petId: string, before?: string): Promise<Result<Post[]>> {
    let query = supabase
      .from('posts')
      .select(POST_SELECT)
      .eq('status', 'published')
      .eq('author_pet_id', petId)
      // 숏폼도 포함한다(2026-08-21 사용자 결정: 프로필엔 게시글·숏폼 전부 쌓인다).
      // 단 mp4를 <Image>에 넣으면 회색 사각형이 되므로(실기로 확인) 그리드는
      // media_type을 보고 영상 표식을 그린다 — 그래서 POST_SELECT에 media_type이 있다.
      .order('created_at', { ascending: false })
      .limit(PAGE_SIZE);
    if (before) query = query.lt('created_at', before);
    const { data, error } = await query;
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(data as unknown as Post[]);
  },

  /** 내가(계정 기준) 좋아요한 게시물 id 집합 — 좋아요는 계정당 1회(0015) */
  async listMyLikes(postIds: string[]): Promise<Result<Set<string>>> {
    if (postIds.length === 0) return ok(new Set());
    const uid = await currentUserId();
    if (!uid.ok) return uid;
    const { data, error } = await supabase
      .from('likes')
      .select('post_id')
      .eq('actor_user_id', uid.value)
      .in('post_id', postIds);
    if (error) return reported(err('NETWORK', error.message));
    return ok(new Set((data ?? []).map((l) => l.post_id)));
  },

  /** 사진 업로드(EXIF 소거) → 활성 펫 명의 게시물 생성. Design §2.2 플로우. */
  async createPost(input: {
    body: string | null;
    petId: string; // v2.0: 게시 주체 펫 필수 (INSERT 정책이 강제)
    photo: { uri: string } | null;
    /** 챌린지 인증 태그 — 참가 펫만 허용 (0017 INSERT 정책) */
    challengeId?: string | null;
    /** 미션 인증샷은 'routine_proof' — 이후 자동 릴스 생성의 선별 기준 (0019 kind check) */
    kind?: 'photo' | 'routine_proof';
  }): Promise<Result<string>> {
    let media: UploadedMedia | null = null;

    if (input.photo) {
      let file: ArrayBuffer;
      try {
        file = await fetch(input.photo.uri).then((r) => r.arrayBuffer());
      } catch (cause) {
        // MEDIA_REJECTED는 USER_FACING(§6.4)이라 기본은 미보고지만, 설계(§4.1·§6.1)는
        // 이 경로를 Sentry 보고 대상으로 명시한다 — report:true로 명시해 동기화한다.
        return reported(err('MEDIA_REJECTED', '사진을 읽지 못했어요.', { cause, report: true }));
      }
      const { data, error } = await supabase.functions.invoke('media-ingest', { body: file });
      // SDK 원문("Edge Function returned a non-2xx status code")이 사용자에게 그대로
      // 뜨던 자리다(시뮬레이터 실기로 확인) — care-service uploadPhoto와 같은 처리.
      if (error) {
        return reported(
          err('MEDIA_REJECTED', '사진을 올리지 못했어요. 잠시 뒤 다시 시도해 주세요.', {
            cause: error,
            report: true,
          }),
        );
      }
      media = (data as { data: UploadedMedia | null }).data;
    }

    // 게시물 + 미디어를 한 트랜잭션으로 (0039 create_post) — 미디어 삽입이 실패하면
    // 게시물도 남지 않는다. 이전엔 두 요청이라 사진 없는 빈 게시물이 피드에 남았다 (#27).
    const { data: postId, error } = await supabase.rpc('create_post', {
      p_pet_id: input.petId,
      p_body: input.body,
      p_kind: input.kind ?? 'photo',
      p_challenge_id: input.challengeId ?? null,
      p_media: media,
    });
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    const post = { id: postId as string };
    track('post_created', {
      kind: input.kind ?? 'photo',
      has_media: media != null,
      is_challenge_proof: input.challengeId != null,
    });
    if (input.challengeId) {
      track('challenge_post_created', { challenge_id: input.challengeId });
    }
    return ok(post.id);
  },

  /**
   * 내 게시물 내용 수정 — 펫 게시물만 이 경로를 지난다 (길동물 공동 피드는 0031
   * 트리거가 서버에서 거부·UI 진입점도 없음). actor 조건으로 남의 글은 0행 no-op.
   */
  async updatePostBody(postId: string, body: string | null): Promise<Result<null>> {
    const uid = await currentUserId();
    if (!uid.ok) return uid;
    const { error } = await supabase
      .from('posts')
      .update({ body })
      .eq('id', postId)
      .eq('actor_user_id', uid.value);
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    track('post_edited', { post_id: postId });
    return ok(null);
  },

  /**
   * 내 게시물 삭제 — soft delete (status='deleted', 0015 정책의 유일한 삭제 경로.
   * DELETE 정책이 없어 하드 삭제는 불가능하다). actor_user_id 조건을 함께 걸어
   * 남의 게시물이면 RLS 에러 대신 0행 no-op이 된다.
   */
  async deletePost(postId: string): Promise<Result<null>> {
    const uid = await currentUserId();
    if (!uid.ok) return uid;
    const { error } = await supabase
      .from('posts')
      .update({ status: 'deleted' })
      .eq('id', postId)
      .eq('actor_user_id', uid.value);
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    track('post_deleted', { post_id: postId });
    return ok(null);
  },

  /**
   * 좋아요 토글 — 활성 펫 명의로 표시, 존재 판정은 계정 축(계정당 1회 유니크와 일치).
   * 다른 펫으로 눌렀던 좋아요도 같은 계정이면 여기서 해제된다.
   */
  async toggleLike(postId: string, petId: string): Promise<Result<{ liked: boolean }>> {
    const uid = await currentUserId();
    if (!uid.ok) return uid;
    const userId = uid.value;
    const { data: existing } = await supabase
      .from('likes')
      .select('post_id')
      .match({ post_id: postId, actor_user_id: userId })
      .maybeSingle();

    if (existing) {
      const { error } = await supabase
        .from('likes')
        .delete()
        .match({ post_id: postId, actor_user_id: userId });
      if (error) return reported(err('NETWORK', error.message));
      return ok({ liked: false });
    }
    const { error } = await supabase
      .from('likes')
      .insert({ post_id: postId, pet_id: petId, actor_user_id: userId });
    if (error) {
      if (error.code === '23505') return ok({ liked: true }); // 경합 — 이미 좋아요 상태
      return reported(err('NETWORK', error.message));
    }
    track('post_liked');
    return ok({ liked: true });
  },

  /** 저장 토글 — user 축 유지 (개인 '나중에 보기' — Design v2.0 확정) */
  async toggleSave(postId: string): Promise<Result<{ saved: boolean }>> {
    const uid = await currentUserId();
    if (!uid.ok) return uid;
    const userId = uid.value;
    const { data: existing } = await supabase
      .from('saves')
      .select('post_id')
      .match({ post_id: postId, user_id: userId })
      .maybeSingle();

    if (existing) {
      const { error } = await supabase
        .from('saves')
        .delete()
        .match({ post_id: postId, user_id: userId });
      if (error) return reported(err('NETWORK', error.message));
      return ok({ saved: false });
    }
    const { error } = await supabase.from('saves').insert({ post_id: postId, user_id: userId });
    if (error) return reported(err('NETWORK', error.message));
    track('post_saved');
    return ok({ saved: true });
  },

  /** 내가 저장한 게시물 id 집합 */
  async listMySaves(postIds: string[]): Promise<Result<Set<string>>> {
    if (postIds.length === 0) return ok(new Set());
    const { data, error } = await supabase
      .from('saves')
      .select('post_id')
      .in('post_id', postIds);
    if (error) return reported(err('NETWORK', error.message));
    return ok(new Set((data ?? []).map((s) => s.post_id)));
  },

  /**
   * 외부 공유 — universal link (pawcketapp.com/p/* → og-card EF가 미리보기 렌더).
   * 설치 기기는 AASA/assetlinks로 앱이 열리고, 미설치는 웹 미리보기 → 스토어 (PRD §25.5)
   */
  async sharePost(post: Post): Promise<Result<void>> {
    try {
      const result = await Share.share({
        message: `${post.body ?? 'Pawcket에서 확인해 보세요'}\nhttps://pawcketapp.com/p/${post.id}`,
      });
      if (result.action === Share.sharedAction) track('post_shared');
      return ok(undefined);
    } catch (cause) {
      return err('UNKNOWN', '공유에 실패했어요.', { cause, report: false });
    }
  },

  /**
   * 댓글 한 페이지 — 최신 COMMENTS_PAGE_SIZE개를 받아 오래된 순으로 돌려준다.
   * `before`(가장 오래된 댓글의 created_at)를 주면 그보다 이전 페이지. 100개에서 끊기던 결함(#26).
   */
  async listComments(postId: string, before?: string): Promise<Result<Comment[]>> {
    let query = supabase
      .from('comments')
      .select(
        'id, actor_user_id, author_pet_id, body, created_at, author_pet:pet_public_profiles!comments_author_pet_id_fkey(handle, name)',
      )
      .eq('post_id', postId)
      .eq('status', 'published')
      .order('created_at', { ascending: false })
      .limit(COMMENTS_PAGE_SIZE);
    if (before) query = query.lt('created_at', before);
    const { data, error } = await query;
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok((data as unknown as Comment[]).reverse());
  },

  /** 내 댓글 삭제 — comments_delete_own(actor_user_id = auth.uid()), 카운터는 트리거가 정정 (#33) */
  async deleteComment(commentId: string): Promise<Result<void>> {
    const { error } = await supabase.from('comments').delete().eq('id', commentId);
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(undefined);
  },

  /** 댓글 — 활성 펫 명의 (author_pet_id 필수, INSERT 정책이 guardian 강제) */
  async addComment(postId: string, petId: string, body: string): Promise<Result<void>> {
    const uid = await currentUserId();
    if (!uid.ok) return uid;
    const { error } = await supabase.from('comments').insert({
      post_id: postId,
      actor_user_id: uid.value,
      author_pet_id: petId,
      body,
    });
    if (error) return reported(err('NETWORK', error.message));
    track('post_commented');
    return ok(undefined);
  },

  /** 신고 — 티어·SLA·T1 즉시 숨김은 DB 트리거가 산정. v2.0: 대상에 pet 추가 (0015) */
  async report(
    targetType: 'post' | 'comment' | 'user' | 'pet' | 'community_animal',
    targetId: string,
    reason: ReportReason,
  ): Promise<Result<void>> {
    const uid = await currentUserId();
    if (!uid.ok) return uid;
    const { error } = await supabase.from('reports').insert({
      reporter_id: uid.value,
      target_type: targetType,
      target_id: targetId,
      reason_code: reason,
    });
    if (error) return reported(err('NETWORK', error.message));
    track('report_submitted', { reason });
    return ok(undefined);
  },

  /** 차단 — 보호자(사람) 단위 (다두 우회 방지, Design v2.0 §3.2 확정) */
  async blockUser(blockedId: string): Promise<Result<void>> {
    const uid = await currentUserId();
    if (!uid.ok) return uid;
    const { error } = await supabase
      .from('blocks')
      .insert({ blocker_id: uid.value, blocked_id: blockedId });
    if (error) return reported(err('NETWORK', error.message));
    return ok(undefined);
  },
};
