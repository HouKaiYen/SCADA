import { useState } from 'react';
import type {
  EquipmentData,
  Point,
} from '@/features/equipment/model/equipment';
import {
  applyRecording,
  draftProblem,
  historyOf,
  recordingDraft,
} from '@/features/equipment/model/point-recording';
import { RecordingFields } from '../RecordingFields';

/** 一般數值點位的歷史記錄方式；水電表使用 PointHistoryFields。 */
export function PointRecordingFields({
  point,
  data,
  onChange,
}: {
  point: Point;
  data: EquipmentData;
  onChange: (next: EquipmentData) => void;
}) {
  const [draft, setDraft] = useState(() => recordingDraft(point.history));
  return (
    <fieldset className="history-fields">
      <legend>歷史記錄</legend>
      <RecordingFields
        draft={draft}
        unit={point.unit}
        onChange={(next) => {
          setDraft(next);
          if (!draftProblem(next))
            onChange(
              applyRecording(data, new Map([[point.id, historyOf(next)]])),
            );
        }}
      />
    </fieldset>
  );
}
