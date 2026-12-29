import { useLayoutEffect, useState, useRef } from 'react';
import type { CommunicationModule } from '../model/address';
import {
  moduleDraft,
  nextUnitId,
  type ModuleDraft,
} from '../model/module-form';

/** 連續新增時，依重新讀取後的模組清單找空站號，解除儲存鎖定後才聚焦。 */
export function useModuleDraft(
  module: CommunicationModule | undefined,
  modules: readonly CommunicationModule[],
  transport: 'tcp' | 'rtu',
) {
  const [fields, setFields] = useState(() =>
    moduleDraft(module, modules, transport),
  );
  const [last, setLast] = useState<number>();
  const nameRef = useRef<HTMLInputElement>(null);
  const draft =
    last === undefined
      ? fields
      : { ...fields, unitId: nextUnitId(modules, transport, last) };
  function setDraft(value: ModuleDraft) {
    setLast(undefined);
    setFields(value);
  }
  function advance() {
    setFields({ ...draft, name: '' });
    setLast(Number(draft.unitId));
  }
  useLayoutEffect(() => {
    if (last !== undefined) nameRef.current?.focus();
  }, [last]);
  return { draft, setDraft, nameRef, advance };
}
