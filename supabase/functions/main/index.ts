// Edge Runtime main 라우터 — 로컬 스택 전용 (Act-1, 🔴#2)
//
// CLI 2.112의 로컬 edge_runtime은 main 서비스 워커가 없으면
// 'failed to determine entrypoint'로 부팅에 실패한다(함수별 [functions.*] 선언만으로는
// 부족함을 실행으로 확인). 이 라우터는 요청 경로의 첫 세그먼트로 함수를 찾아
// user worker를 만들어 위임한다 — 호스팅 환경에는 배포하지 않는다(함수별 개별 배포).
//
// 참조: supabase/edge-runtime self-hosted main 예제 패턴.

// EdgeRuntime 전역은 supabase edge-runtime이 주입한다 (Deno 표준 아님)
declare const EdgeRuntime: {
  userWorkers: {
    create(options: {
      servicePath: string;
      memoryLimitMb?: number;
      workerTimeoutMs?: number;
      envVars?: [string, string][];
    }): Promise<{ fetch(req: Request): Promise<Response> }>;
  };
};

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const segments = url.pathname.split('/').filter(Boolean);
  const name = segments[0];

  if (!name || name === 'main') {
    return new Response(JSON.stringify({ error: { code: 'NOT_FOUND' } }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const worker = await EdgeRuntime.userWorkers.create({
      servicePath: `/home/deno/functions/${name}`,
      memoryLimitMb: 256,
      workerTimeoutMs: 120_000,
      envVars: Object.entries(Deno.env.toObject()),
    });
    return await worker.fetch(req);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const missing = message.includes('does not exist') || message.includes('NotFound');
    return new Response(
      JSON.stringify({ error: { code: missing ? 'NOT_FOUND' : 'WORKER_BOOT_FAILED', message } }),
      { status: missing ? 404 : 500, headers: { 'Content-Type': 'application/json' } },
    );
  }
});
