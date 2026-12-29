import { sectionNames, type ReportData, type SectionId } from '../model/report';
import { sectionViews } from './ReportSections';

/** 報表本體：畫面預覽與列印是同一份內容。 */
export function ReportPreview({
  data,
  title,
  facts,
  sections,
}: {
  data: ReportData;
  title: string;
  /** 期間、範圍、產生時間等，與匯出的報表資訊相同 */
  facts: readonly (readonly [string, string])[];
  sections: readonly SectionId[];
}) {
  return (
    <article className="mgmt-report" aria-label="報表預覽">
      <header>
        <h2>{title}</h2>
        <dl>
          {facts.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </header>
      {sections.length === 0 && <p>請至少勾選一項內容。</p>}
      {sections.map((id) => {
        const Section = sectionViews[id];
        return (
          <section key={id}>
            <h3>{sectionNames[id]}</h3>
            <Section data={data} />
          </section>
        );
      })}
    </article>
  );
}
