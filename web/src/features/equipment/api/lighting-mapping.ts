import type { ColorTempConfig, LightingConfig } from '../model/equipment';
import { record, list } from './point-mapping';

function colorTempFromBody(value: unknown): ColorTempConfig | undefined {
  const body = record(value);
  const pointId = typeof body.pointId === 'string' ? body.pointId : '';
  if (body.mode === 'stepless')
    return {
      mode: 'stepless',
      pointId,
      min: Number(body.min),
      max: Number(body.max),
      kelvinMin: Number(body.kelvinMin),
      kelvinMax: Number(body.kelvinMax),
    };
  if (body.mode === 'steps')
    return {
      mode: 'steps',
      pointId,
      steps: list(body.steps).map((item) => {
        const step = record(item);
        return {
          value: Number(step.value),
          text: String(step.name ?? ''),
          kelvin: Number(step.kelvin),
        };
      }),
    };
  return undefined;
}

function colorTempToBody(config: ColorTempConfig | undefined) {
  if (!config) return null;
  const { pointId, ...rest } = config;
  return {
    pointId: pointId || null,
    ...(rest.mode === 'stepless'
      ? rest
      : {
          mode: rest.mode,
          steps: rest.steps.map(({ text, value, kelvin }) => ({
            name: text,
            value,
            kelvin,
          })),
        }),
  };
}

/** 照明功能格的伺服器內容換成前端的設定；null 為沒有設定（舊設備），每格都空為空物件。 */
export function lightingFromBody(value: unknown): LightingConfig | undefined {
  if (value === null || value === undefined) return undefined;
  const body = record(value);
  const colorTemp = colorTempFromBody(body.colorTemp ?? {});
  const dimmer = record(body.dimmer);
  const pointId = typeof dimmer.pointId === 'string' ? dimmer.pointId : '';
  const config: LightingConfig = {
    ...(typeof body.switchPointId === 'string' && {
      switchPointId: body.switchPointId,
    }),
    ...(colorTemp && { colorTemp }),
  };
  if (dimmer.mode === 'stepless')
    return {
      ...config,
      dimmer: {
        mode: 'stepless',
        pointId,
        min: Number(dimmer.min),
        max: Number(dimmer.max),
      },
    };
  if (dimmer.mode === 'steps')
    return {
      ...config,
      dimmer: {
        mode: 'steps',
        pointId,
        steps: list(dimmer.steps).map((item) => {
          const step = record(item);
          return { value: Number(step.value), text: String(step.name ?? '') };
        }),
      },
    };
  return config;
}

/** 前端的照明功能格設定換成送給伺服器的內容；沒有設定為 null。 */
export function lightingToBody(lighting: LightingConfig | undefined) {
  if (!lighting) return null;
  const { dimmer } = lighting;
  return {
    switchPointId: lighting.switchPointId ?? null,
    dimmer: dimmer
      ? {
          mode: dimmer.mode,
          pointId: dimmer.pointId || null,
          ...(dimmer.mode === 'stepless'
            ? { min: dimmer.min, max: dimmer.max }
            : {
                steps: dimmer.steps.map(({ text, value }) => ({
                  name: text,
                  value,
                })),
              }),
        }
      : null,
    colorTemp: colorTempToBody(lighting.colorTemp),
  };
}
