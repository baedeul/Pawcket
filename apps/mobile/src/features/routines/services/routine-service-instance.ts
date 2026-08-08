// Application: 앱 전역 루틴 서비스 싱글턴 (sqlite 큐 배선 — Design §11.3 확정)
// TODO(게이트 1): timezone을 profiles.timezone에서 로드하도록 확장
import { getQueueStore } from '@/lib/queue-singleton';
import { createRoutineService } from './routine-service';

export const routineService = createRoutineService(getQueueStore, 'Asia/Seoul');
