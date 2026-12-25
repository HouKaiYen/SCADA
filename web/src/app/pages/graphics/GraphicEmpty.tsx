import { Link } from 'react-router';

const pagesHref = '/engineering?step=pages';

export function GraphicEmpty({
  text,
  editing,
}: {
  text: string;
  editing: boolean;
}) {
  return (
    <section className="panel graphic-empty">
      <p>{text}</p>
      {editing ? (
        <Link to={pagesHref}>前往「子系統及頁面」</Link>
      ) : (
        <p>請由工程人員在「子系統及頁面」設定。</p>
      )}
    </section>
  );
}
