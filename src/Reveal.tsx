import { useState } from "react";
import type { Dict } from "./i18n";
import type { Payload } from "./draw";

export function Reveal({ t, p }: { t: Dict; p: Payload | null }) {
  const [shown, setShown] = useState(false);

  if (!p)
    return (
      <section className="card center">
        <div className="big">🤔</div>
        <h1>{t.badLink}</h1>
        <p className="muted">{t.badLinkSub}</p>
        <a className="primary" href="#/">{t.home}</a>
      </section>
    );

  return (
    <section className="card center">
      {p.e && <div className="progress">{p.e}</div>}
      <h1>{t.hello(p.g)}</h1>
      {!shown ? (
        <>
          <p className="muted">{t.revealIntro}</p>
          <button className="gift" onClick={() => setShown(true)} aria-label={t.tapReveal}>
            🎁
          </button>
          <p className="muted">{t.tapReveal}</p>
        </>
      ) : (
        <>
          <p className="muted">{t.youGot}</p>
          <div className="target">{p.r}</div>
          {p.b && <p className="pill">💰 {t.budgetLine(p.b)}</p>}
          <p className="muted">{t.keepSecret}</p>
        </>
      )}
      <a className="ghost link" href="#/" onClick={() => location.reload()}>
        {t.makeOwn}
      </a>
    </section>
  );
}
