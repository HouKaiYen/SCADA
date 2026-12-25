import { createQueryClient } from '@/shared/api';
import { createRealtimeConnection } from '@/shared/realtime';

/** 整個應用程式共用的查詢快取與即時連線。 */
export const queryClient = createQueryClient();
export const realtime = createRealtimeConnection();
/** 登入頁的訪客警報通知使用獨立連線，切到監控畫面時不必等前一條連線停止。 */
export const loginRealtime = createRealtimeConnection();
