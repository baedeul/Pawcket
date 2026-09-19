// Application: 현재 로그인 사용자 식별 (Design §6.2)
//
// 여러 서비스가 `const { data: user } = await supabase.auth.getUser()` 뒤에
// `user.user!.id`로 단언하고 있었다. getUser()는 세션이 없거나 만료돼도 **거부하지 않고**
// `{ data: { user: null }, error }`로 resolve하므로, 그 단언은 런타임 TypeError가 된다.
// Result를 반환한다고 선언한 메서드가 거부된 프로미스를 돌려주는 셈이라 §6.2 위반이고,
// 화면에는 에러 메시지 대신 크래시로 나온다.
//
// 여기 한 곳으로 모아 호출부가 `if (!uid.ok) return uid;`로 흘려보낼 수 있게 한다.
// Result의 실패 분기에는 타입 인자가 없어 어떤 Result<T>로도 그대로 반환된다.
import { supabase } from '@/lib/supabase';
import { err, ok, type Result } from '@/domain/result';
import { reported } from '@/services/error-reporter';

const REVERIFY_MESSAGE = '로그인이 만료됐어요. 다시 로그인해 주세요.';

/** 현재 사용자 UUID. 세션이 없으면 AUTH_REVERIFY, 조회 자체가 실패하면 NETWORK. */
export async function currentUserId(): Promise<Result<string>> {
  const { data, error } = await supabase.auth.getUser();

  if (error) {
    // 401·403은 세션 문제, 그 외(타임아웃·DNS·5xx)는 연결 문제로 나눈다.
    // 둘을 뭉뚱그리면 비행기 모드에서 "다시 로그인하라"고 하게 된다.
    const status = (error as { status?: number }).status;
    if (status === 401 || status === 403) {
      return err('AUTH_REVERIFY', REVERIFY_MESSAGE, { cause: error });
    }
    return reported(err('NETWORK', error.message, { cause: error }));
  }

  const id = data.user?.id;
  if (!id) return err('AUTH_REVERIFY', REVERIFY_MESSAGE);
  return ok(id);
}

/**
 * 로컬 세션의 사용자 UUID — 네트워크를 타지 않는다(getSession). 오프라인 큐가 기록 소유자를
 * 적을 때(#10)와 flush가 "지금 로그인한 계정"을 판정할 때 쓴다. 세션이 없으면 null.
 */
export async function currentSessionUserId(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.user.id ?? null;
  } catch {
    return null;
  }
}
