import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr';
import { RealtimeConnection } from './connection';

const retryDelays = [0, 2000, 5000];

/** 建立連到後端 /hubs/realtime 的即時連線（同源帶登入 Cookie），斷線後持續重試。 */
export function createRealtimeConnection(url = '/hubs/realtime') {
  const hub = new HubConnectionBuilder()
    .withUrl(url)
    .withAutomaticReconnect({
      nextRetryDelayInMilliseconds: ({ previousRetryCount }) =>
        retryDelays[previousRetryCount] ?? 10000,
    })
    .configureLogging(LogLevel.Warning)
    .build();
  return new RealtimeConnection(hub);
}
