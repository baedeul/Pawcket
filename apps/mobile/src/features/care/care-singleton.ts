// Application: care 서비스 싱글턴 — 오프라인 큐 저장소를 공유한다 (routine과 같은 큐)
import { getQueueStore } from '@/lib/queue-singleton';
import { createCareService } from './services/care-service';

export const careService = createCareService(getQueueStore);
