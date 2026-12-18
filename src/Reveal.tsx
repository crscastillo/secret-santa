import { useState } from "react";
import type { Dict } from "./i18n";
import type { Payload } from "./draw";
import { formatWhen } from "./when";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export function Reveal({ t, p }: { t: Dict; p: Payload | null }) {
  const [shown, setShown] = useState(false);

  if (!p)
    return (
      <Card className="animate-in fade-in zoom-in-95 duration-300">
        <CardContent className="items-center py-10 text-center">
          <div className="text-6xl">🤔</div>
          <h1 className="text-2xl font-extrabold">{t.badLink}</h1>
          <p className="text-muted-foreground">{t.badLinkSub}</p>
          <Button asChild className="w-full">
            <a href="#/">{t.home}</a>
          </Button>
        </CardContent>
      </Card>
    );

  return (
    <Card className="animate-in fade-in zoom-in-95 duration-300">
      <CardContent className="items-center py-10 text-center">
        {p.e && (
          <span className="rounded-full bg-secondary/10 px-4 py-1 text-sm font-bold text-secondary">{p.e}</span>
        )}
        {p.d && formatWhen(p.d, t.locale) && <span className="text-sm font-semibold text-muted-foreground">🗓️ {formatWhen(p.d, t.locale)}</span>}
        <h1 className="text-2xl font-extrabold">{t.hello(p.g)}</h1>
        {!shown ? (
          <>
            <p className="text-muted-foreground">{t.revealIntro}</p>
            <button
              onClick={() => setShown(true)}
              aria-label={t.tapReveal}
              className="animate-wiggle text-[110px] leading-none transition-transform hover:scale-110 active:scale-95"
            >
              🎁
            </button>
            <p className="text-muted-foreground">{t.tapReveal}</p>
          </>
        ) : (
          <>
            <p className="text-muted-foreground">{t.youGot}</p>
            <div className="animate-pop break-words text-4xl font-black text-primary sm:text-5xl">{p.r}</div>
            {p.b && (
              <span className="rounded-full bg-accent/20 px-4 py-2 font-semibold text-accent-foreground">
                💰 {t.budgetLine(p.b)}
              </span>
            )}
            <p className="text-muted-foreground">{t.keepSecret}</p>
          </>
        )}
        <Button
          variant="link"
          asChild
          className="mt-2"
          onClick={() => location.reload()}
        >
          <a href="#/">{t.makeOwn}</a>
        </Button>
      </CardContent>
    </Card>
  );
}
