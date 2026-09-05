// Application: 숏폼 서비스 (Design v2.0 §2.2·§4, migration 0019)
// 업로드: 클라 재인코딩(메타 소거) → video-ingest EF(위치 atom 검증) → posts(kind='short')
import { supabase } from '@/lib/supabase';
import { transcodeForShorts } from '@/lib/video-transcode';
import { discardTemp, extractFrame, trimVideo } from '@/lib/video-edit';
import { coverTimeInOutput, editSummary, needsTrim, type ShortDraft } from '@/domain/video-trim';
import { codeFromErrorBody, err, messageFromErrorBody, ok, type Result } from '@/domain/result';
import { track } from '@/services/analytics';
import { reported } from '@/services/error-reporter';
import { currentUserId } from '@/services/session';
import type { Post } from '@/features/feed/services/feed-service';

export const SHORTS_PAGE_SIZE = 10;
const PAGE_SIZE = SHORTS_PAGE_SIZE;

const SHORT_SELECT =
  '*, post_media(storage_path, width, height, media_type, duration_seconds, poster_path), author_pet:pet_public_profiles!posts_author_pet_id_fkey(handle, name, avatar_path), challenge:challenges(title, slug)';

export interface ShortPost extends Post {
  post_media: {
    storage_path: string;
    width: number | null;
    height: number | null;
    media_type: 'image' | 'video';
    duration_seconds: number | null;
    poster_path: string | null;
  }[];
}

export const shortsService = {
  /** 숏폼 피드 — kind='short' 시간순 (V1: For You 점수 미적용, 세로 스와이프 소비) */
  async listShorts(before?: string): Promise<Result<ShortPost[]>> {
    let query = supabase
      .from('posts')
      .select(SHORT_SELECT)
      .eq('status', 'published')
      .eq('kind', 'short')
      .order('created_at', { ascending: false })
      .limit(PAGE_SIZE);
    if (before) query = query.lt('created_at', before);
    const { data, error } = await query;
    if (error) return reported(err('NETWORK', error.message, { cause: error }));
    return ok(data as unknown as ShortPost[]);
  },

  /** 업로드 — 편집(트림·음소거) → 재인코딩 → EF 검증·저장 → 커버 → 게시물 생성 (활성 펫 명의) */
  async upload(input: {
    draft: ShortDraft;
    petId: string;
    body: string | null;
    challengeId?: string | null;
  }): Promise<Result<string>> {
    const { draft } = input;
    const temp: string[] = [];
    try {
      // 0) 편집 — 구간을 잘랐거나 소리를 껐을 때만 FFmpeg 1회. 편집이 없으면 기존과 같은 경로.
      let workingUri = draft.sourceUri;
      if (needsTrim(draft.range, draft.durationMs) || draft.mute) {
        try {
          workingUri = await trimVideo(draft.sourceUri, {
            startMs: draft.range.startMs,
            endMs: draft.range.endMs,
            removeAudio: draft.mute,
          });
          temp.push(workingUri);
        } catch (cause) {
          return err('VIDEO_REJECTED', '영상을 자르지 못했어요. 구간을 조금 바꿔 다시 시도해 주세요.', { cause });
        }
      }

      // 1) 클라 재인코딩 (메타데이터 소거 — 실패는 VIDEO_REJECTED로 안내)
      let cleanUri: string;
      try {
        cleanUri = await transcodeForShorts(workingUri);
      } catch (cause) {
        return err('VIDEO_REJECTED', '영상 변환에 실패했어요. 다른 영상으로 시도해 주세요.', {
          cause,
        });
      }

      let file: ArrayBuffer;
      try {
        file = await fetch(cleanUri).then((r) => r.arrayBuffer());
      } catch (cause) {
        return err('VIDEO_REJECTED', '영상을 읽지 못했어요.', { cause });
      }

      // 2) 서버 검증·저장 (위치 atom 잔존 시 여기서 거부된다)
      const { data, error } = await supabase.functions.invoke('video-ingest', { body: file });
      if (error) {
        const context = (error as { context?: { body?: unknown } }).context;
        const body = context?.body;
        return err(
          codeFromErrorBody(body) === 'UNKNOWN' ? 'VIDEO_REJECTED' : codeFromErrorBody(body),
          messageFromErrorBody(body) ?? '영상 업로드에 실패했어요.',
        );
      }
      const media = (data as {
        data: { storage_path: string; duration_seconds: number } | null;
      }).data;
      if (!media) return err('VIDEO_REJECTED', '영상 처리에 실패했어요.');

      // 2.5) 커버 — 편집 결과 파일에서 프레임을 뽑아 media-ingest(EXIF 소거)로. 실패해도 업로드는 계속(poster null).
      const posterPath = await uploadCover(workingUri, coverTimeInOutput(draft.coverMs, draft.range), temp);

      // 3) 게시물 생성
      const uid = await currentUserId();
      if (!uid.ok) return uid;
      const { data: post, error: postError } = await supabase
        .from('posts')
        .insert({
          actor_user_id: uid.value,
          author_pet_id: input.petId,
          body: input.body,
          kind: 'short',
          challenge_id: input.challengeId ?? null,
        })
        .select('id')
        .single();
      if (postError) return reported(err('NETWORK', postError.message, { cause: postError }));

      const { error: mediaError } = await supabase.from('post_media').insert({
        post_id: post.id,
        storage_path: media.storage_path,
        media_type: 'video',
        duration_seconds: media.duration_seconds,
        poster_path: posterPath,
      });
      if (mediaError) return reported(err('UNKNOWN', mediaError.message, { report: true }));

      const summary = editSummary(draft);
      track('short_edited', { ...summary, duration: media.duration_seconds });
      track('short_uploaded', { duration: media.duration_seconds });
      return ok(post.id);
    } finally {
      void discardTemp(temp);
    }
  },
};

/** 커버 프레임 → media-ingest. 부가 기능이라 어떤 실패도 null로 흡수(보고만 한다). */
async function uploadCover(videoUri: string, timeMs: number, temp: string[]): Promise<string | null> {
  try {
    const frameUri = await extractFrame(videoUri, { timeMs, maxWidth: 720, quality: 80 });
    temp.push(frameUri);
    const file = await fetch(frameUri).then((r) => r.arrayBuffer());
    const { data, error } = await supabase.functions.invoke('media-ingest', { body: file });
    if (error) {
      reported(err('MEDIA_REJECTED', '커버 업로드 실패', { cause: error, report: true }));
      return null;
    }
    return (data as { data: { storage_path: string } | null }).data?.storage_path ?? null;
  } catch (cause) {
    reported(err('MEDIA_REJECTED', '커버 추출 실패', { cause, report: true }));
    return null;
  }
}
