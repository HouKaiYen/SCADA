export type Point = {
  pointId: string;
  pointName: string;
  deviceId: string;
  deviceName: string;
};
export type Alarm = {
  id: string;
  name: string;
  category: string;
  priority: number;
  pagePath: string | null;
  raisedAt: string;
  recoveredAt: string | null;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
  incomplete: boolean;
  triggeredPointIds: string[];
  triggeredSources: Point[];
};
export type Permissions = {
  control: boolean;
  import: boolean;
  passwordChangeRecommended: boolean;
};

export class RequestError extends Error {
  constructor(public status: number) {
    super(
      status === 403
        ? '你的帳號沒有這項權限。'
        : `操作未完成（HTTP ${status}）。`,
    );
  }
}

export async function request<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const response = await fetch(path, options);
  if (!response.ok) throw new RequestError(response.status);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function jsonPost(body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}
