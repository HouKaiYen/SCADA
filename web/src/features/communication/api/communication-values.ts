import type { LinkStatus } from '../model/communication';

export const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};
export const list = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

export const asLinkStatus = (value: unknown): LinkStatus =>
  value === 'online' || value === 'partial' || value === 'offline'
    ? value
    : 'noData';
