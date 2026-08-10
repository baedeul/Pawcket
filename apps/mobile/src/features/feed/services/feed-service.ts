// Application: 피드·게시물·신고·차단 서비스 (Design §2.2·§5, PRD 7.1·17장)
// 게이트 1: 팔로잉+큐레이션, 사진만. 미디어는 media-ingest EF 경유(EXIF 소거).
import { Share } from 'react-native';
import { supabase } from '@/lib/supabase';
import { err, ok, type Result } from '@/domain/result';
import type { ReportReason } from '@/domain/report-tiers';
import { track } from '@/services/analytics';
import { reported } from '@/services/error-reporter';
import { currentUserId } from '@/services/session';

export interface Post {
  id: string;
  author_id: string | null;
  pet_id: string | null;
  body: string | null;
  kind: 'photo' | 'routine_proof';
  like_count: number;
  comment_count: number;
  created_at: string;
  post_media: { storage_path: string; width: number | null; height: number | null }[];
}

export interface Comment {
  id: string;
  author_id: string | null;
  body: string;
  created_at: string;
}

const PAGE_SIZE = 20;

interface UploadedMedia {
  storage_path: string;
  width: number | null;
  height: number | null;
}

export const feedService = {
  /** 팔로잉 + 운영 큐레이션(featured), 시간순 keyset 페이지네이션. 차단 필터는 RLS가 담당. */
  async listFeed(before?: string): Promise<Result<Post[]>> {
    const { data: follows } = await supabase.from('follows').select('followee_id');
    const followeeIds = (follows ?? []).map((f) => f.followee_id);

    let query = supabase
      .from('posts')
      .select('*, post_media(storage_path, width, height)')
      .eq('status', 'published')
      .order('created_at', { ascending: false })
      .limit(PAGE_SIZE);
    if (before) query = query.lt('created_at', before);
    if (followeeIds.length > 0) {
      query = query.or(`featured.eq.true,author_id.in.(${followeeIds.join(',')})`);
    } else {
      query = query.eq('featured', true); // 콜드스타트: 큐레이션만 (PRD 7.1)
    }

    const { data, error } = await query;
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(data as Post[]);
  },

  /** 내가 좋아요한 게시물 id 집합 (토글 상태 표시용) */
  async listMyLikes(postIds: string[]): Promise<Result<Set<string>>> {
    if (postIds.length === 0) return ok(new Set());
    const { data, error } = await supabase
      .from('likes')
      .select('post_id')
      .in('post_id', postIds);
    if (error) return reported(err('NETWORK', error.message));
    return ok(new Set((data ?? []).map((l) => l.post_id)));
  },

  /** 사진 업로드(EXIF 소거) → 게시물 생성. Design §2.2 플로우. */
  async createPost(input: {
    body: string | null;
    petId: string | null;
    photo: { uri: string } | null;
  }): Promise<Result<string>> {
    let media: UploadedMedia | null = null;

    if (input.photo) {
      let file: ArrayBuffer;
      try {
        file = await fetch(input.photo.uri).then((r) => r.arrayBuffer());
      } catch (cause) {
        return err('MEDIA_REJECTED', '사진을 읽지 못했어요.', { cause });
      }
      const { data, error } = await supabase.functions.invoke('media-ingest', { body: file });
      if (error) return err('MEDIA_REJECTED', error.message);
      media = (data as { data: UploadedMedia | null }).data;
    }

    const uid = await currentUserId();
    if (!uid.ok) return uid;
    const { data: post, error } = await supabase
      .from('posts')
      .insert({ author_id: uid.value, pet_id: input.petId, body: input.body, kind: 'photo' })
      .select('id')
      .single();
    if (error) return reported(err('NETWORK', error.message, { cause: error }));

    if (media) {
      const { error: mediaError } = await supabase
        .from('post_media')
        .insert({ post_id: post.id, ...media });
      if (mediaError) return reported(err('UNKNOWN', mediaError.message, { report: true }));
    }
    track('post_created', { kind: 'photo', has_media: media != null });
    return ok(post.id);
  },

  /** 좋아요 토글 — 현재 상태를 조회해 반전 (재좋아요 PK 충돌 버그 수정) */
  async toggleLike(postId: string): Promise<Result<{ liked: boolean }>> {
    const uid = await currentUserId();
    if (!uid.ok) return uid;
    const userId = uid.value;
    const { data: existing } = await supabase
      .from('likes')
      .select('post_id')
      .match({ post_id: postId, user_id: userId })
      .maybeSingle();

    if (existing) {
      const { error } = await supabase
        .from('likes')
        .delete()
        .match({ post_id: postId, user_id: userId });
      if (error) return reported(err('NETWORK', error.message));
      return ok({ liked: false });
    }
    const { error } = await supabase.from('likes').insert({ post_id: postId, user_id: userId });
    if (error) return reported(err('NETWORK', error.message));
    track('post_liked');
    return ok({ liked: true });
  },

  /** 저장 토글 — toggleLike와 동일 패턴 (saves 테이블: 0003, RLS saves_own) */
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

  /** 외부 공유 — OS 공유 시트 + 딥링크(app.json scheme: pawcket) */
  async sharePost(post: Post): Promise<Result<void>> {
    try {
      const result = await Share.share({
        message: `${post.body ?? 'Pawcket에서 확인해 보세요'}\npawcket://post/${post.id}`,
      });
      if (result.action === Share.sharedAction) track('post_shared');
      return ok(undefined);
    } catch (cause) {
      return err('UNKNOWN', '공유에 실패했어요.', { cause, report: false });
    }
  },

  async listComments(postId: string): Promise<Result<Comment[]>> {
    const { data, error } = await supabase
      .from('comments')
      .select('id, author_id, body, created_at')
      .eq('post_id', postId)
      .eq('status', 'published')
      .order('created_at', { ascending: true })
      .limit(100);
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(data as Comment[]);
  },

  async addComment(postId: string, body: string): Promise<Result<void>> {
    const uid = await currentUserId();
    if (!uid.ok) return uid;
    const { error } = await supabase
      .from('comments')
      .insert({ post_id: postId, author_id: uid.value, body });
    if (error) return reported(err('NETWORK', error.message));
    track('post_commented');
    return ok(undefined);
  },

  /** 신고 — 티어·SLA·T1 즉시 숨김은 DB 트리거가 산정 (0003·0005: 클라는 사유만 전송) */
  async report(
    targetType: 'post' | 'comment' | 'user',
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
