import { Link } from 'react-router';
import { siteInfo } from '@/features/equipment';
import type { DeviceImportForm } from '../hooks/use-device-import';
import { useTemplateLibrary } from '../hooks/use-template-library';
import { builtInTemplates } from '../model/built-in-templates';
import { TemplateFileButton } from './TemplateFileButton';
import { TemplateSelect } from './TemplateSelect';

/** 選擇內建、自己匯入的設定檔，或電腦中的檔案，並顯示型號摘要。 */
export function DeviceFileField({ form }: { form: DeviceImportForm }) {
  const site = siteInfo();
  const { own } = useTemplateLibrary();
  const { file, template, bacnet, readFile, choose } = form;
  const isBuiltIn = builtInTemplates.some(({ id }) => id === template?.id);
  const listed = isBuiltIn || own.some(({ id }) => id === template?.id);

  return (
    <>
      <span>設定檔</span>
      <div>
        <div className="import-inline">
          <TemplateSelect
            value={listed ? template!.id : ''}
            own={own}
            empty={{ label: '選擇設定檔…', disabled: true }}
            onChoose={(picked) => picked && choose(picked)}
          />
          <TemplateFileButton
            label="從電腦選檔案…"
            onPick={(picked) => void readFile(picked)}
          />
          {file?.name && <strong>{file.name}</strong>}
        </div>
        {template && (
          <p className="hint">
            {template.name}｜{bacnet ? 'BACnet/IP' : 'Modbus'}｜
            {site.subsystemName(template.subsystemId)}｜{template.loops}{' '}
            迴路，每迴路 {template.points.length} 點
          </p>
        )}
        {isBuiltIn && (
          <p className="hint">
            內建設定檔請先核對設備手冊的位址；不同時到設定檔編輯器複製一份修改。
          </p>
        )}
        {!file && (
          <p className="hint">
            沒有適合的設定檔？到
            <Link to="/engineering/device-files">設定檔編輯器</Link>
            製作，或複製內建的修改。
          </p>
        )}
      </div>
    </>
  );
}
