import {
  areaNames,
  objectTypes,
  type Area,
  type ModbusArea,
} from '@/features/communication';

export const areaLabel = (area: Area) =>
  area in areaNames
    ? areaNames[area as ModbusArea].replace(/（.*）/, '')
    : (objectTypes.find((item) => item.area === area)?.code ?? area);
