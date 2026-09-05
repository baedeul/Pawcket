// Application: Community Animal Network 서비스 (pawcket-care Design §2·§4)
//
// 규약 (Design §9): Result 반환·throw 금지, 화면은 supabase를 직접 만지지 않는다,
// 주체는 명시 인자로 받는다 — 여기서는 petId 대신 SubjectRef로 일반화한다(V2에서 펫이
// 같은 함수들을 타게 될 때 시그니처를 바꾸지 않기 위한 이음매).
//
// 위치 규약: 원좌표는 RPC 인자로만 전달한다. 조회면(카드·돌봄 로그)에는 셀 중심과
// 반경 버킷만 오며, 정확 좌표는 getPreciseCoords()가 권한을 통과할 때만 돌려준다.
import { supabase } from '@/lib/supabase';
import { currentUserId } from '@/services/session';
import type { QueueStore } from '@/lib/offline-queue';
import { newIdempotencyKey } from '@/lib/uuid';
import { codeFromRpcHint, err, ok, type Result } from '@/domain/result';
import { reported } from '@/services/error-reporter';
import { track } from '@/services/analytics';
import { RPC_TIMEOUT_MS, TIMED_OUT, withTimeout } from '@/services/queue-flush';

/** V2에서 펫도 같은 경로를 타도록 넓혀 둔 주체 참조 (Design §1.9 계약) */
export type SubjectRef =
  | { type: 'community_animal'; id: string }
  | { type: 'pet'; id: string };

export interface Coords {
  lat: number;
  lng: number;
}

/** 발견 탭 카드 — 위치는 셀 중심과 반경 버킷뿐이다 (원좌표 없음) */
export interface AnimalCard {
  id: string;
  handle: string;
  name: string;
  species: 'dog' | 'cat';
  sex: 'unknown' | 'male' | 'female';
  neutered: 'unknown' | 'yes' | 'no';
  features_text: string | null;
  status: string;
  is_verified: boolean;
  contributor_count: number;
  sighting_count: number;
  last_seen_at: string | null;
  area_label: string | null;
  cell_lat: number | null;
  cell_lng: number | null;
  radius_bucket: string | null;
  fed_today: boolean;
  watered_today: boolean;
}

/** 등록 전 비교 후보 — 거리는 셀 기준 근사(100m 단위)다 */
export interface DuplicateCandidate {
  animal_id: string;
  handle: string;
  name: string;
  species: 'dog' | 'cat';
  approx_distance_m: number;
  last_seen_at: string | null;
  sighting_count: number;
  media_path: string | null;
}

export interface NearbyAnimal extends AnimalCard {
  approx_distance_m: number;
  /** 화면 표기명 — 내 별명이 있으면 별명, 없으면 공용 이름(등록 시엔 자동 ID와 같다, 0032) */
  display_name: string;
}

export interface CareLogEntry {
  id: string;
  animal_id: string;
  kind: 'sighted' | 'fed' | 'watered' | 'med';
  created_at: string;
  recorder_handle: string | null;
  recorder_name: string | null;
}

export interface InfoEdit {
  id: string;
  animal_id: string;
  field: string;
  old_value: string | null;
  new_value: string | null;
  status: 'pending' | 'applied' | 'rejected';
  proposed_by: string | null;
  created_at: string;
}

/** 프로필 탭 "내가 돌보는 아이들" 항목 — 공용 카드 + 나만 보는 별명 */
export interface CaredAnimal extends AnimalCard {
  alias: string | null;
  /** 화면 표기용 — 별명이 있으면 별명, 없으면 공용 이름 */
  display_name: string;
  tier: 'contributor' | 'trusted';
}

/** 길동물 주체 게시물 — 공동 프로필 일상 탭·프로필 탭 그리드가 함께 쓴다 */
/** 내 별명 전부 — RLS가 내 행만 돌려준다. 실패하면 빈 맵(표기는 공용 이름으로 폴백). */
async function listAliasMap(): Promise<Map<string, string>> {
  const { data } = await supabase.from('animal_aliases').select('animal_id, alias');
  return new Map((data ?? []).map((r) => [r.animal_id as string, r.alias as string]));
}

export interface AnimalPost {
  id: string;
  body: string | null;
  like_count: number;
  comment_count: number;
  created_at: string;
  post_media: {
    storage_path: string;
    width: number | null;
    height: number | null;
    media_type: 'image' | 'video';
  }[];
}

/** log_care 결과 — 기록됐거나, 최근 기록이 있어 확인을 요구하거나 */
export type CareOutcome =
  | { logged: true; offline: boolean }
  | { logged: false; recentRecorder: string | null; recentMinutesAgo: number | null };

export type SightingKind = 'sighted' | 'fed' | 'watered' | 'med';

export interface RegisterAnimalInput {
  name: string;
  species: 'dog' | 'cat';
  coords: Coords;
  /** 비교 화면에서 "다른 동물이에요"로 검토한 후보들 — 미검토 시 서버가 거부한다 */
  reviewedCandidateIds: string[];
  /** 강아지는 지자체 신고 안내 확인이 필수 단계다 (PRD §10.1) */
  dogReportAcknowledged?: boolean;
  handle?: string | null;
  sex?: 'unknown' | 'male' | 'female';
  neutered?: 'unknown' | 'yes' | 'no';
  featuresText?: string | null;
  areaLabel?: string | null;
  note?: string | null;
  mediaPaths?: string[];
}

const CARD_COLUMNS = '*';

function animalId(subject: SubjectRef): Result<string> {
  if (subject.type !== 'community_animal') {
    // V1은 길동물만 다룬다. V2에서 펫 분기가 붙을 자리 (Design §1.9)
    return err('UNKNOWN', '아직 지원하지 않는 주체예요.');
  }
  return ok(subject.id);
}

export function createCareService(getStore: () => Promise<QueueStore>) {
  /** 오프라인 적재 — 실패하면 기록이 어디에도 남지 않으므로 반드시 알린다 (§6.2) */
  async function enqueue(
    kind: 'confirm_sighting' | 'log_care',
    id: string,
    payload: Record<string, unknown>,
  ): Promise<Result<void>> {
    try {
      const store = await getStore();
      await store.enqueue({ id, kind, payload, attempts: 0, createdAt: Date.now() });
      return ok(undefined);
    } catch (cause) {
      return reported(
        err('NETWORK', '기록을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.', {
          cause,
          report: true,
        }),
      );
    }
  }

  return {
    /**
     * 발견 탭 — 주변 길동물. 후보 RPC(거리·최근 목격)와 카드 뷰(밥·물·참여자)를 합친다.
     * 요청 좌표는 서버가 셀로 스냅해 비교하므로 이 경로에 원좌표는 남지 않는다.
     */
    async listNearby(coords: Coords, radiusM = 1500): Promise<Result<NearbyAnimal[]>> {
      const { data: near, error } = await supabase.rpc('find_nearby_animal_candidates', {
        p_lat: coords.lat,
        p_lng: coords.lng,
        p_species: null,
        p_radius_m: radiusM,
      });
      if (error) return reported(err(codeFromRpcHint(error.hint ?? undefined), error.message));

      const rows = (near ?? []) as DuplicateCandidate[];
      if (rows.length === 0) return ok([]);

      const { data: cards, error: cardError } = await supabase
        .from('community_animal_cards')
        .select(CARD_COLUMNS)
        .in('id', rows.map((r) => r.animal_id));
      if (cardError) return reported(err('NETWORK', cardError.message, { cause: cardError }));

      // 발견자는 어디서나 별명으로 본다 (0032) — 지도 핀·리스트 표기명에 내 별명을 합친다
      const aliases = await listAliasMap();
      const byId = new Map((cards ?? []).map((c) => [(c as AnimalCard).id, c as AnimalCard]));
      const merged = rows
        .map((r) => {
          const card = byId.get(r.animal_id);
          return card
            ? {
                ...card,
                approx_distance_m: r.approx_distance_m,
                display_name: aliases.get(card.id) ?? card.name,
              }
            : null;
        })
        .filter((x): x is NearbyAnimal => x !== null);
      return ok(merged);
    },

    /**
     * 사진 업로드 — media-ingest EF가 EXIF/GPS를 물리적으로 소거한 뒤 저장한다.
     * 길동물 사진은 배경만으로도 위치가 드러날 수 있어 메타데이터 제거가 필수다 (PRD §12.2).
     */
    async uploadPhoto(uri: string): Promise<Result<string>> {
      let file: ArrayBuffer;
      try {
        file = await fetch(uri).then((r) => r.arrayBuffer());
      } catch (cause) {
        // MEDIA_REJECTED는 USER_FACING(§6.4)이라 기본은 미보고지만, 설계(§4.1·§6.1)는
        // 이 경로를 Sentry 보고 대상으로 명시한다 — report:true로 명시해 동기화한다.
        return reported(err('MEDIA_REJECTED', '사진을 읽지 못했어요.', { cause, report: true }));
      }
      const { data, error } = await supabase.functions.invoke('media-ingest', { body: file });
      // SDK 원문("Edge Function returned a non-2xx status code")이 그대로 사용자에게
      // 뜨던 자리다(실기로 확인). 원인은 cause로 넘겨 Sentry가 갖게 하고, 화면에는
      // 사람이 읽을 문장을 준다.
      if (error) {
        return reported(
          err('MEDIA_REJECTED', '사진을 올리지 못했어요. 잠시 뒤 다시 시도해 주세요.', {
            cause: error,
            report: true,
          }),
        );
      }
      const path = (data as { data: { storage_path: string } | null }).data?.storage_path;
      if (!path) return reported(err('MEDIA_REJECTED', '사진을 저장하지 못했어요.', { report: true }));
      return ok(path);
    },

    /** 등록 전 사전 비교 — 이 결과를 사용자가 검토해야 등록이 열린다 (PRD §10.1) */
    async findCandidates(
      coords: Coords,
      species: 'dog' | 'cat',
    ): Promise<Result<DuplicateCandidate[]>> {
      const { data, error } = await supabase.rpc('find_nearby_animal_candidates', {
        p_lat: coords.lat,
        p_lng: coords.lng,
        p_species: species,
        p_radius_m: 1000,
      });
      if (error) return reported(err(codeFromRpcHint(error.hint ?? undefined), error.message));
      return ok((data ?? []) as DuplicateCandidate[]);
    },

    async getAnimal(id: string): Promise<Result<AnimalCard | null>> {
      const { data, error } = await supabase
        .from('community_animal_cards')
        .select(CARD_COLUMNS)
        .eq('id', id)
        .maybeSingle();
      if (error) return reported(err('NETWORK', error.message, { cause: error }));
      return ok((data as AnimalCard) ?? null);
    },

    /**
     * 새 길동물 등록. 서버가 후보 미검토를 거부하므로(DUPLICATE_REVIEW_REQUIRED)
     * 화면은 반드시 findCandidates → 비교 → reviewedCandidateIds 순서를 지켜야 한다.
     * 등록은 사진·위치가 함께 필요해 오프라인 큐를 태우지 않는다.
     */
    async registerAnimal(input: RegisterAnimalInput): Promise<Result<AnimalCard>> {
      const { data, error } = await supabase.rpc('register_community_animal', {
        p_name: input.name,
        p_species: input.species,
        p_lat: input.coords.lat,
        p_lng: input.coords.lng,
        p_idempotency_key: newIdempotencyKey(),
        p_reviewed_ids: input.reviewedCandidateIds,
        p_dog_report_ack: input.dogReportAcknowledged ?? false,
        p_handle: input.handle ?? null,
        p_sex: input.sex ?? 'unknown',
        p_neutered: input.neutered ?? 'unknown',
        p_features_text: input.featuresText ?? null,
        p_area_label: input.areaLabel ?? null,
        p_note: input.note ?? null,
        p_media_paths: input.mediaPaths ?? [],
      });
      if (error) return reported(err(codeFromRpcHint(error.hint ?? undefined), error.message));
      track('animal_registered', { species: input.species });
      return ok(data as AnimalCard);
    },

    /**
     * "이 아이 맞아요" — 목격 + 밥/물 확인을 단일 호출로.
     * 길에서 쓰는 기능이라 신호가 없을 수 있다: 응답이 없으면 큐에 적재하고
     * 낙관적 성공을 돌려준다(서버 멱등키가 중복을 흡수한다).
     */
    async confirmSighting(
      subject: SubjectRef,
      kinds: SightingKind[],
      coords: Coords,
      opts?: { note?: string | null; mediaPaths?: string[] },
    ): Promise<Result<{ offline: boolean }>> {
      const id = animalId(subject);
      if (!id.ok) return id;

      const key = newIdempotencyKey();
      const payload = {
        p_animal_id: id.value,
        p_kinds: kinds.length > 0 ? kinds : ['sighted'],
        p_lat: coords.lat,
        p_lng: coords.lng,
        p_idempotency_key: key,
        p_note: opts?.note ?? null,
        p_media_paths: opts?.mediaPaths ?? [],
      };

      const result = await withTimeout(supabase.rpc('confirm_sighting', payload), RPC_TIMEOUT_MS);
      if (result === TIMED_OUT) {
        const queued = await enqueue('confirm_sighting', key, payload);
        if (!queued.ok) return queued;
        track('sighting_confirmed', { kinds: kinds.join(','), offline: true });
        return ok({ offline: true });
      }

      const { error } = result;
      if (error) {
        const code = codeFromRpcHint(error.hint ?? undefined);
        if (code !== 'UNKNOWN') return reported(err(code, error.message));
        const queued = await enqueue('confirm_sighting', key, payload); // 네트워크성 오류
        if (!queued.ok) return queued;
        track('sighting_confirmed', { kinds: kinds.join(','), offline: true });
        return ok({ offline: true });
      }

      track('sighting_confirmed', { kinds: kinds.join(','), offline: false });
      return ok({ offline: false });
    },

    /**
     * 돌봄 기록. 최근 90분 내 같은 종류 기록이 있으면 서버가 기록하지 않고
     * (logged=false, 최근 기록자, 경과 분)을 돌려준다 — 화면은 확인 시트를 띄우고
     * force=true로 다시 부른다. 차단이 아니라 정보 공유다 (PRD §10.5).
     */
    async logCare(
      subject: SubjectRef,
      kind: SightingKind,
      coords: Coords | null,
      opts?: { force?: boolean },
    ): Promise<Result<CareOutcome>> {
      const id = animalId(subject);
      if (!id.ok) return id;

      const key = newIdempotencyKey();
      const payload = {
        p_animal_id: id.value,
        p_kind: kind,
        p_idempotency_key: key,
        p_lat: coords?.lat ?? null,
        p_lng: coords?.lng ?? null,
        p_force: opts?.force ?? false,
      };

      const result = await withTimeout(supabase.rpc('log_care', payload), RPC_TIMEOUT_MS);
      if (result === TIMED_OUT) {
        // 오프라인에서는 중복 안내를 받을 수 없다. 사용자의 의도를 그대로 보존해
        // 재전송하고(force는 사용자가 이미 선택한 값), 서버가 최종 판정한다.
        const queued = await enqueue('log_care', key, payload);
        if (!queued.ok) return queued;
        track('care_logged', { kind, forced: payload.p_force, offline: true });
        return ok({ logged: true, offline: true });
      }

      const { data, error } = result;
      if (error) {
        const code = codeFromRpcHint(error.hint ?? undefined);
        if (code !== 'UNKNOWN') return reported(err(code, error.message));
        const queued = await enqueue('log_care', key, payload);
        if (!queued.ok) return queued;
        track('care_logged', { kind, forced: payload.p_force, offline: true });
        return ok({ logged: true, offline: true });
      }

      const row = (data as
        | { logged: boolean; recent_recorder: string | null; recent_minutes_ago: number | null }[]
        | null)?.[0];
      if (row && row.logged === false) {
        track('care_warning_shown', { kind });
        return ok({
          logged: false,
          recentRecorder: row.recent_recorder,
          recentMinutesAgo: row.recent_minutes_ago,
        });
      }
      track('care_logged', { kind, forced: payload.p_force, offline: false });
      return ok({ logged: true, offline: false });
    },

    /** 프로필 "돌봄" 탭 — 기록자·시각은 보이되 위치는 담기지 않는 공개면 */
    async listCareLog(animalIdValue: string, limit = 50): Promise<Result<CareLogEntry[]>> {
      const { data, error } = await supabase
        .from('animal_care_log')
        .select('*')
        .eq('animal_id', animalIdValue)
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) return reported(err('NETWORK', error.message, { cause: error }));
      return ok((data ?? []) as CareLogEntry[]);
    },

    /** 공동 프로필 "일상" 탭 + 프로필 탭 그리드 — posts에 저장된 길동물 주체 게시물.
     * media_type은 그리드가 영상 글에 <Image> 대신 재생 표식을 그리는 데 필요하다. */
    async listAnimalPosts(animalIdValue: string, limit = 20): Promise<Result<AnimalPost[]>> {
      const { data, error } = await supabase
        .from('posts')
        .select('*, post_media(storage_path, width, height, media_type, poster_path)')
        .eq('subject_type', 'community_animal')
        .eq('subject_id', animalIdValue)
        .eq('status', 'published')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) return reported(err('NETWORK', error.message, { cause: error }));
      // post_media를 []로 정규화 — 모달·그리드 양쪽이 널 가드 없이 쓴다
      return ok(((data ?? []) as AnimalPost[]).map((p) => ({ ...p, post_media: p.post_media ?? [] })));
    },

    async createAnimalPost(
      subject: SubjectRef,
      body: string,
      opts?: { coords?: Coords | null; media?: { storage_path: string; width?: number; height?: number }[] },
    ): Promise<Result<{ id: string }>> {
      const id = animalId(subject);
      if (!id.ok) return id;
      const { data, error } = await supabase.rpc('create_animal_post', {
        p_animal_id: id.value,
        p_body: body,
        p_idempotency_key: newIdempotencyKey(),
        p_lat: opts?.coords?.lat ?? null,
        p_lng: opts?.coords?.lng ?? null,
        p_media: opts?.media ?? [],
      });
      if (error) return reported(err(codeFromRpcHint(error.hint ?? undefined), error.message));
      track('animal_post_created');
      return ok(data as { id: string });
    },

    /** 정확 좌표 — 본인 기록(계층 2)이나 신뢰 Contributor(계층 3)만 통과한다 */
    async getPreciseCoords(sightingId: string): Promise<Result<Coords | null>> {
      const { data, error } = await supabase.rpc('get_sighting_coords', {
        p_sighting_id: sightingId,
      });
      if (error) return reported(err(codeFromRpcHint(error.hint ?? undefined), error.message));
      const row = (data as { lat: number; lng: number }[] | null)?.[0];
      return ok(row ? { lat: row.lat, lng: row.lng } : null);
    },

    /** 프로필 탭 "내가 돌보는 아이들" — 내가 기록한 적 있는 길동물 + 내 별명 (V1.1)
     *  contributors의 select 정책은 서클 행까지 보여주므로 내 행만 명시 필터한다.
     *  별명은 RLS가 내 것만 주지만(0031), 의도를 코드에도 남긴다. */
    async listMyCaredAnimals(): Promise<Result<CaredAnimal[]>> {
      const uid = await currentUserId();
      if (!uid.ok) return uid;

      const mine = await supabase
        .from('animal_contributors')
        .select('animal_id, tier')
        .eq('user_id', uid.value);
      if (mine.error) return reported(err('NETWORK', mine.error.message, { cause: mine.error }));
      const rows = (mine.data ?? []) as { animal_id: string; tier: 'contributor' | 'trusted' }[];
      if (rows.length === 0) return ok([]);

      const ids = rows.map((r) => r.animal_id);
      const [cards, aliases] = await Promise.all([
        supabase.from('community_animal_cards').select('*').in('id', ids),
        supabase.from('animal_aliases').select('animal_id, alias').eq('user_id', uid.value),
      ]);
      if (cards.error) return reported(err('NETWORK', cards.error.message, { cause: cards.error }));
      if (aliases.error) {
        return reported(err('NETWORK', aliases.error.message, { cause: aliases.error }));
      }

      const aliasBy = new Map(
        ((aliases.data ?? []) as { animal_id: string; alias: string }[]).map((a) => [
          a.animal_id,
          a.alias,
        ]),
      );
      const tierBy = new Map(rows.map((r) => [r.animal_id, r.tier]));
      return ok(
        ((cards.data ?? []) as AnimalCard[]).map((c) => {
          const alias = aliasBy.get(c.id) ?? null;
          return {
            ...c,
            alias,
            display_name: alias ?? c.name,
            tier: tierBy.get(c.id) ?? 'contributor',
          };
        }),
      );
    },

    /** 이 아이에게 지어둔 내 별명 — RLS가 내 행만 준다 */
    async getAlias(animalIdValue: string): Promise<Result<string | null>> {
      const { data, error } = await supabase
        .from('animal_aliases')
        .select('alias')
        .eq('animal_id', animalIdValue)
        .maybeSingle();
      if (error) return reported(err('NETWORK', error.message, { cause: error }));
      return ok((data as { alias: string } | null)?.alias ?? null);
    },

    /** 내 별명 설정 — 승인 불필요(개인 데이터). 공용 이름은 Wiki(propose_info_edit)로만. */
    async setAlias(subject: SubjectRef, alias: string): Promise<Result<void>> {
      const id = animalId(subject);
      if (!id.ok) return id;
      const trimmed = alias.trim();
      // 서버 check(1~30자)와 같은 규칙 — 왕복 없이 바로 알려주기 위한 사전 검증일 뿐,
      // 진짜 강제는 0031 제약이다.
      if (trimmed.length === 0 || trimmed.length > 30) {
        return err('INVALID_INPUT', '별명은 1~30자로 지어주세요.');
      }
      const uid = await currentUserId();
      if (!uid.ok) return uid;
      const { error } = await supabase
        .from('animal_aliases')
        .upsert(
          { user_id: uid.value, animal_id: id.value, alias: trimmed },
          { onConflict: 'user_id,animal_id' },
        );
      if (error) {
        // RLS with check(is_caretaker) 위반 — 42501이 그대로 새면 영어 원문이 뜬다
        if ((error as { code?: string }).code === '42501') {
          return err('NOT_CONTRIBUTOR', '이 아이를 한 번이라도 기록하면 별명을 지을 수 있어요.');
        }
        return reported(err(codeFromRpcHint(error.hint ?? undefined), error.message));
      }
      track('animal_alias_set');
      return ok(undefined);
    },

    async clearAlias(animalIdValue: string): Promise<Result<void>> {
      const { error } = await supabase
        .from('animal_aliases')
        .delete()
        .eq('animal_id', animalIdValue);
      if (error) return reported(err('NETWORK', error.message, { cause: error }));
      return ok(undefined);
    },

    /** 돌봄 알림 — "밥 주러 갈 시간"을 자기 자신에게 건다 (0029, PRD v2.1 §10.3).
     *  Contributor만 걸 수 있다 — RLS가 막지만, 화면도 기록 전에는 권하지 않는다. */
    async getCareReminder(animalIdValue: string): Promise<Result<string | null>> {
      const { data, error } = await supabase
        .from('notification_schedules')
        .select('fire_time')
        .eq('animal_id', animalIdValue)
        .eq('category', 'care_task')
        .eq('active', true)
        .maybeSingle();
      if (error) return reported(err('NETWORK', error.message, { cause: error }));
      // '09:00:00' → '09:00' — 화면이 초를 다룰 일이 없다
      return ok(data?.fire_time ? String(data.fire_time).slice(0, 5) : null);
    },

    async setCareReminder(subject: SubjectRef, fireTime: string): Promise<Result<void>> {
      const id = animalId(subject);
      if (!id.ok) return id;
      const uid = await currentUserId();
      if (!uid.ok) return uid;

      // 알림은 아이 하나에 하나다. upsert 대신 지우고 넣는다 — 부분 유니크 인덱스를
      // 걸면 0002의 펫 알림(하루 여러 개)까지 제약을 받는다.
      const { error: delError } = await supabase
        .from('notification_schedules')
        .delete()
        .eq('animal_id', id.value)
        .eq('category', 'care_task');
      if (delError) return reported(err('NETWORK', delError.message, { cause: delError }));

      const { error } = await supabase.from('notification_schedules').insert({
        animal_id: id.value,
        user_id: uid.value,
        category: 'care_task',
        fire_time: fireTime,
      });
      if (error) return reported(err(codeFromRpcHint(error.hint ?? undefined), error.message));
      track('care_reminder_set');
      return ok(undefined);
    },

    async clearCareReminder(animalIdValue: string): Promise<Result<void>> {
      const { error } = await supabase
        .from('notification_schedules')
        .delete()
        .eq('animal_id', animalIdValue)
        .eq('category', 'care_task');
      if (error) return reported(err('NETWORK', error.message, { cause: error }));
      return ok(undefined);
    },

    async joinCareTeam(subject: SubjectRef): Promise<Result<void>> {
      const id = animalId(subject);
      if (!id.ok) return id;
      const { error } = await supabase.rpc('join_care_team', { p_animal_id: id.value });
      if (error) return reported(err(codeFromRpcHint(error.hint ?? undefined), error.message));
      track('care_team_joined');
      return ok(undefined);
    },

    async listPendingEdits(animalIdValue: string): Promise<Result<InfoEdit[]>> {
      const { data, error } = await supabase
        .from('animal_info_edits')
        .select('*')
        .eq('animal_id', animalIdValue)
        .eq('status', 'pending')
        .order('created_at', { ascending: false });
      if (error) return reported(err('NETWORK', error.message, { cause: error }));
      return ok((data ?? []) as InfoEdit[]);
    },

    /** Wiki식 수정 제안 — 반영은 다른 Contributor의 승인이 있어야 한다 (PRD §10.6) */
    async proposeInfoEdit(
      subject: SubjectRef,
      field: 'name' | 'sex' | 'neutered' | 'features_text' | 'area_label',
      newValue: string,
    ): Promise<Result<InfoEdit>> {
      const id = animalId(subject);
      if (!id.ok) return id;
      const { data, error } = await supabase.rpc('propose_info_edit', {
        p_animal_id: id.value,
        p_field: field,
        p_new_value: newValue,
      });
      if (error) return reported(err(codeFromRpcHint(error.hint ?? undefined), error.message));
      track('info_edit_proposed', { field });
      return ok(data as InfoEdit);
    },

    async resolveInfoEdit(editId: string, approve: boolean): Promise<Result<InfoEdit>> {
      const { data, error } = await supabase.rpc('resolve_info_edit', {
        p_edit_id: editId,
        p_approve: approve,
      });
      if (error) return reported(err(codeFromRpcHint(error.hint ?? undefined), error.message));
      track('info_edit_resolved', { approved: approve });
      return ok(data as InfoEdit);
    },

    /** 중복 판정 라벨 — 병합은 하지 않는다 (오병합은 비가역, PRD §10.1) */
    async labelDuplicate(aId: string, bId: string, same: boolean): Promise<Result<void>> {
      const { error } = await supabase.rpc('label_duplicate', {
        p_a: aId,
        p_b: bId,
        p_same: same,
      });
      if (error) return reported(err(codeFromRpcHint(error.hint ?? undefined), error.message));
      track('animal_candidate_labeled', { same });
      return ok(undefined);
    },
  };
}
