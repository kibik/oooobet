"use client";

/**
 * The year in lunches, told one screen at a time.
 *
 * It is a story, not a dashboard: each screen holds one fact, arrives when it
 * scrolls into view, and counts itself up. Swipe, scroll, arrows or a tap on
 * the right half all move forward. Everything honours prefers-reduced-motion,
 * where the numbers simply appear.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { formatMoney, roundIn } from "@/lib/money";
import type { NominationKey, Person, WrappedFacts } from "@/lib/itogi";
import { initial } from "@/lib/utils";

const MONTHS = [
  "январь", "февраль", "март", "апрель", "май", "июнь",
  "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь",
];
const WEEKDAYS = [
  "воскресеньям", "понедельникам", "вторникам", "средам",
  "четвергам", "пятницам", "субботам",
];

/** Money the way its currency is paid: whole roubles, dirhams with fils. */
const fmt = (value: number, currency: string) =>
  formatMoney(roundIn(value, currency), currency);

const n = (value: number) =>
  new Intl.NumberFormat("ru-RU").format(Math.round(value));

const dateLabel = (date: Date) =>
  new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long" }).format(
    new Date(date)
  );

function plural(count: number, one: string, few: string, many: string) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod100 >= 11 && mod100 <= 19) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

const reduceMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A number that counts itself up once its screen arrives. */
function useCountUp(target: number, active: boolean, duration = 1500) {
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (!active) return;
    if (reduceMotion()) {
      setValue(target);
      return;
    }
    let raf = 0;
    const started = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / duration);
      setValue(target * (1 - Math.pow(1 - t, 3)));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, target, duration]);

  return value;
}

function Big({
  value,
  active,
  suffix,
  currency,
}: {
  value: number;
  active: boolean;
  suffix?: string;
  currency?: string;
}) {
  const shown = useCountUp(value, active);
  // Roubles count up in whole roubles, dirhams in fils — the way each is paid
  const text = currency
    ? formatMoney(roundIn(shown, currency), currency)
    : n(shown);
  // A long sum would otherwise wrap mid-number
  const size =
    text.length > 10 ? "xs" : text.length > 7 ? "sm" : "md";
  return (
    <div className="itg-number tabular-nums" data-size={size}>
      {text}
      {suffix && <span className="itg-suffix">{suffix}</span>}
    </div>
  );
}

function Avatar({ person, size = 40 }: { person: Person; size?: number }) {
  const [broken, setBroken] = useState(false);
  const style = { width: size, height: size, fontSize: size * 0.4 };

  if (person.avatarUrl && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={person.avatarUrl}
        alt={person.name}
        style={style}
        className="rounded-full object-cover shrink-0 bg-white/20"
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <span
      style={style}
      className="rounded-full shrink-0 bg-white/20 inline-flex items-center justify-center font-semibold"
    >
      {initial(person.name)}
    </span>
  );
}

/** One screen of the story. */
function Slide({
  tone,
  active,
  children,
}: {
  tone: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className={`itg-slide itg-tone-${tone}`} data-active={active}>
      <div className="itg-inner">{children}</div>
    </section>
  );
}

function Line({
  delay = 0,
  className = "",
  children,
}: {
  delay?: number;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`itg-reveal ${className}`}
      style={{ ["--d" as string]: `${delay}ms` }}
    >
      {children}
    </div>
  );
}

/** A ranked list that grows its bars when the screen arrives. */
function Bars({
  rows,
  active,
  startDelay = 300,
}: {
  rows: Array<{
    key: string;
    label: React.ReactNode;
    value: number;
    caption: string;
  }>;
  active: boolean;
  startDelay?: number;
}) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <div className="w-full space-y-2.5 text-left">
      {rows.map((row, i) => (
        <Line key={row.key} delay={startDelay + i * 90}>
          <div className="flex items-center gap-2.5 text-sm">
            <span className="w-5 shrink-0 text-right opacity-60 tabular-nums">
              {i + 1}
            </span>
            <span className="flex-1 min-w-0 truncate">{row.label}</span>
            <span className="tabular-nums opacity-80 shrink-0">
              {row.caption}
            </span>
          </div>
          <div className="itg-track mt-1 ml-7">
            <div
              className="itg-fill"
              style={{
                width: active ? `${Math.max(4, (row.value / max) * 100)}%` : "0%",
                transitionDelay: `${startDelay + i * 90}ms`,
              }}
            />
          </div>
        </Line>
      ))}
    </div>
  );
}

export default function Itogi({ facts }: { facts: WrappedFacts }) {
  const scroller = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState(0);
  // Where the last tap or key asked to go: pressing twice in a row during one
  // smooth scroll must move two screens, not land on the same one twice.
  const target = useRef(0);

  const main = facts.money[0];
  const second = facts.money[1];

  // Each entry is one screen; a fact we have no data for simply never appears.
  const slides = useMemo(() => {
    const list: Array<{ tone: string; render: (on: boolean) => React.ReactNode }> =
      [];

    list.push({
      tone: "hero",
      render: () => (
        <>
          <Line delay={0}>
            <div className="itg-kicker">oooobet!</div>
          </Line>
          <Line delay={150}>
            <h1 className="itg-title logo-gradient">Итоги {facts.year}</h1>
          </Line>
          <Line delay={350}>
            <p className="itg-lead">
              Год обедов в{"\u00A0"}цифрах: кто что ел, кто за{"\u00A0"}всех
              платил и{"\u00A0"}сколько это стоило
            </p>
          </Line>
          <Line delay={700} className="itg-hint">
            <span className="itg-chevron" aria-hidden>
              ↓
            </span>
            листай
          </Line>
        </>
      ),
    });

    list.push({
      tone: "orders",
      render: (on) => (
        <>
          <Line delay={0}>
            <p className="itg-lead">Мы собирались на{"\u00A0"}обед</p>
          </Line>
          <Big value={facts.orders} active={on} />
          <Line delay={400}>
            <p className="itg-lead">
              {plural(facts.orders, "раз", "раза", "раз")}
            </p>
          </Line>
          <Line delay={700} className="itg-note">
            Это {n(facts.days)} {plural(facts.days, "день", "дня", "дней")} в
            {"\u00A0"}году, когда кто-то первым спросил «что берём?».
            {facts.longestStreak > 1 && (
              <>
                {" "}
                Самая длинная серия — {facts.longestStreak}{" "}
                {plural(facts.longestStreak, "день", "дня", "дней")} подряд.
              </>
            )}
          </Line>
        </>
      ),
    });

    if (facts.busiestWeekday || facts.busiestMonth || facts.favouriteTime) {
      list.push({
        tone: "rhythm",
        render: () => (
          <>
            <Line delay={0}>
              <p className="itg-lead">Ритм года</p>
            </Line>
            {facts.busiestWeekday && (
              <Line delay={200}>
                <div className="itg-fact">
                  <span className="itg-fact-value">
                    по {WEEKDAYS[facts.busiestWeekday.weekday]}
                  </span>
                  <span className="itg-fact-label">
                    заказывали чаще всего — {facts.busiestWeekday.orders}{" "}
                    {plural(facts.busiestWeekday.orders, "раз", "раза", "раз")}
                  </span>
                </div>
              </Line>
            )}
            {facts.busiestMonth && (
              <Line delay={400}>
                <div className="itg-fact">
                  <span className="itg-fact-value">
                    {MONTHS[facts.busiestMonth.month]}
                  </span>
                  <span className="itg-fact-label">
                    самый голодный месяц — {facts.busiestMonth.orders}{" "}
                    {plural(facts.busiestMonth.orders, "заказ", "заказа", "заказов")}
                  </span>
                </div>
              </Line>
            )}
            {facts.favouriteTime && (
              <Line delay={600}>
                <div className="itg-fact">
                  <span className="itg-fact-value">{facts.favouriteTime}</span>
                  <span className="itg-fact-label">
                    любимое время дедлайна: до{"\u00A0"}этой минуты все успевали
                    выбрать
                  </span>
                </div>
              </Line>
            )}
          </>
        ),
      });
    }

    list.push({
      tone: "dishes",
      render: (on) => (
        <>
          <Line delay={0}>
            <p className="itg-lead">Съедено блюд</p>
          </Line>
          <Big value={facts.dishes} active={on} />
          <Line delay={500} className="itg-note">
            {n(facts.uniqueDishes)} разных названий из{"\u00A0"}меню{" "}
            {n(facts.restaurants)}{" "}
            {plural(facts.restaurants, "ресторана", "ресторанов", "ресторанов")}.
            В{"\u00A0"}среднем{" "}
            {(facts.dishes / Math.max(1, facts.orders)).toFixed(1).replace(".", ",")}{" "}
            блюда на
            {"\u00A0"}заказ.
          </Line>
        </>
      ),
    });

    if (facts.dishOfTheYear) {
      const dish = facts.dishOfTheYear;
      list.push({
        tone: "dish",
        render: (on) => (
          <>
            <Line delay={0}>
              <p className="itg-lead">Блюдо года</p>
            </Line>
            <Line delay={200}>
              <div className="itg-headline">{dish.name}</div>
            </Line>
            <Big value={dish.count} active={on} suffix=" раз" />
            <Line delay={600} className="itg-note">
              Его брали {dish.fans}{" "}
              {plural(dish.fans, "человек", "человека", "человек")} — столько
              раз подряд не{"\u00A0"}ошибаются.
            </Line>
          </>
        ),
      });
    }

    if (facts.topDishes.length > 1) {
      list.push({
        tone: "chart",
        render: (on) => (
          <>
            <Line delay={0}>
              <p className="itg-lead">Что мы ели весь год</p>
            </Line>
            <div className="mt-6 w-full">
              <Bars
                active={on}
                rows={facts.topDishes.slice(0, 8).map((d) => ({
                  key: d.name,
                  label: d.name,
                  value: d.count,
                  caption: `${d.count}`,
                }))}
              />
            </div>
          </>
        ),
      });
    }

    if (facts.priciestDish) {
      const d = facts.priciestDish;
      list.push({
        tone: "pricey",
        render: (on) => (
          <>
            <Line delay={0}>
              <p className="itg-lead">Самое дорогое блюдо года</p>
            </Line>
            <Line delay={200}>
              <div className="itg-headline">{d.name}</div>
            </Line>
            <Big value={d.price} active={on} currency={d.currency} />
            <Line delay={600} className="itg-note itg-person">
              <Avatar person={d.person} size={36} />
              <span>
                в{"\u00A0"}корзине у{"\u00A0"}<b>{d.person.name}</b> — и
                {"\u00A0"}никто не{"\u00A0"}спорил
              </span>
            </Line>
          </>
        ),
      });
    }

    if (facts.topPlaces.length > 1) {
      list.push({
        tone: "places",
        render: (on) => (
          <>
            <Line delay={0}>
              <p className="itg-lead">Куда мы возвращались</p>
            </Line>
            <div className="mt-6 w-full">
              <Bars
                active={on}
                rows={facts.topPlaces.map((p) => ({
                  key: p.name,
                  label: p.name,
                  value: p.orders,
                  caption: `${p.orders}`,
                }))}
              />
            </div>
          </>
        ),
      });
    }

    if (main) {
      list.push({
        tone: "money",
        render: (on) => (
          <>
            <Line delay={0}>
              <p className="itg-lead">Съедено на</p>
            </Line>
            <Big value={main.food} active={on} currency={main.currency} />
            <Line delay={500} className="itg-note">
              За {main.orders}{" "}
              {plural(main.orders, "заказ", "заказа", "заказов")}
              {second && (
                <>
                  {" "}
                  — и{"\u00A0"}ещё{" "}
                  {fmt(second.food, second.currency)} в{"\u00A0"}другой
                  валюте
                </>
              )}
              .
            </Line>
          </>
        ),
      });

      list.push({
        tone: "fees",
        render: (on) => (
          <>
            <Line delay={0}>
              <p className="itg-lead">Доставка и{"\u00A0"}сборы</p>
            </Line>
            <Big value={main.extras} active={on} currency={main.currency} />
            <Line delay={500} className="itg-note">
              Столько мы отдали за{"\u00A0"}то, чтобы не{"\u00A0"}выходить из
              {"\u00A0"}офиса. Это{" "}
              {Math.round((main.extras / Math.max(1, main.food)) * 100)}% сверху
              к{"\u00A0"}еде
              {main.saved > 0 && (
                <>
                  , зато скидки отыграли{" "}
                  {fmt(main.saved, main.currency)}
                </>
              )}
              .
            </Line>
          </>
        ),
      });

      if (main.biggestBill) {
        const bill = main.biggestBill;
        list.push({
          tone: "bill",
          render: (on) => (
            <>
              <Line delay={0}>
                <p className="itg-lead">Средний чек на{"\u00A0"}человека</p>
              </Line>
              <Big value={main.avgBill} active={on} currency={main.currency} />
              <Line delay={500} className="itg-note itg-person">
                <Avatar person={bill.person} size={36} />
                <span>
                  рекорд дня — <b>{bill.person.name}</b>,{" "}
                  {fmt(bill.amount, main.currency)} за{"\u00A0"}один
                  обед {dateLabel(bill.date)}
                </span>
              </Line>
            </>
          ),
        });
      }
    }

    if (facts.topEaters.length > 1 && main) {
      list.push({
        tone: "people",
        render: (on) => (
          <>
            <Line delay={0}>
              <p className="itg-lead">Кто сколько наел</p>
            </Line>
            <div className="mt-6 w-full">
              <Bars
                active={on}
                rows={facts.topEaters.slice(0, 6).map((e) => ({
                  key: e.id,
                  label: (
                    <span className="inline-flex items-center gap-2">
                      <Avatar person={e} size={22} />
                      <span className="truncate">{e.name}</span>
                    </span>
                  ),
                  value: e.spent,
                  caption: fmt(e.spent, main.currency),
                }))}
              />
            </div>
          </>
        ),
      });
    }

    if (facts.feeder) {
      const feeder = facts.feeder;
      list.push({
        tone: "feeder",
        render: (on) => (
          <>
            <Line delay={0}>
              <p className="itg-lead">Кормилец года</p>
            </Line>
            <Line delay={200}>
              <div className="itg-portrait">
                <Avatar person={feeder} size={96} />
              </div>
            </Line>
            <Line delay={350}>
              <div className="itg-headline">{feeder.name}</div>
            </Line>
            <Big value={feeder.orders} active={on} />
            <Line delay={700} className="itg-note">
              Столько {plural(feeder.orders, "раз", "раза", "раз")} заказ был
              оформлен и{"\u00A0"}оплачен за{"\u00A0"}всех — остальные
              переводили потом.
            </Line>
          </>
        ),
      });
    }

    // Titles and wording live here; who won what is decided in the facts
    const AWARDS: Record<
      NominationKey,
      { title: string; value: (metric: number) => string }
    > = {
      mostDishes: {
        title: "Главный едок",
        value: (m) => `${m} ${plural(m, "блюдо", "блюда", "блюд")} за\u00A0год`,
      },
      explorer: {
        title: "Исследователь меню",
        value: (m) =>
          `${m} ${plural(m, "разное блюдо", "разных блюда", "разных блюд")} за\u00A0год — больше всех`,
      },
      loyal: {
        title: "Не пропускал обед",
        value: (m) =>
          `${m} ${plural(m, "заказ", "заказа", "заказов")} из\u00A0${facts.orders}`,
      },
      fastest: {
        title: "Выбирает быстрее всех",
        value: (m) =>
          `${m} ${plural(m, "минута", "минуты", "минут")} на\u00A0раздумья`,
      },
      quickPay: {
        title: "Переводит не глядя",
        value: (m) =>
          `${m} ${plural(m, "минута", "минуты", "минут")} до «я\u00A0перевёл»`,
      },
      debtor: {
        title: "Самый напоминаемый",
        value: (m) =>
          `${m} ${plural(m, "напоминание", "напоминания", "напоминаний")} от\u00A0бота`,
      },
    };

    const heroes = facts.nominations.map((nom) => ({
      key: nom.key,
      title: AWARDS[nom.key].title,
      person: nom.person,
      value: AWARDS[nom.key].value(nom.metric),
    }));

    if (heroes.length) {
      list.push({
        tone: "heroes",
        render: () => (
          <>
            <Line delay={0}>
              <p className="itg-lead">Номинации года</p>
            </Line>
            <div className="mt-6 w-full space-y-2.5">
              {heroes.map((hero, i) => (
                <Line key={hero.key} delay={250 + i * 110}>
                  <div className="itg-card">
                    <Avatar person={hero.person} size={42} />
                    <div className="min-w-0">
                      <div className="text-xs uppercase tracking-wide opacity-70">
                        {hero.title}
                      </div>
                      <div className="font-semibold truncate">
                        {hero.person.name}
                      </div>
                      <div className="text-sm opacity-80">{hero.value}</div>
                    </div>
                  </div>
                </Line>
              ))}
            </div>
          </>
        ),
      });
    }

    if (facts.duo) {
      const duo = facts.duo;
      list.push({
        tone: "duo",
        render: (on) => (
          <>
            <Line delay={0}>
              <p className="itg-lead">Обеденная пара года</p>
            </Line>
            <Line delay={250}>
              <div className="itg-portrait itg-duo">
                <Avatar person={duo.a} size={88} />
                <Avatar person={duo.b} size={88} />
              </div>
            </Line>
            <Line delay={450}>
              <div className="itg-headline">
                {duo.a.name} и{"\u00A0"}
                {duo.b.name}
              </div>
            </Line>
            <Big value={duo.orders} active={on} suffix=" обедов вместе" />
          </>
        ),
      });
    }

    if (facts.dubai) {
      const dubai = facts.dubai;
      list.push({
        tone: "dubai",
        render: (on) => (
          <>
            <Line delay={0}>
              <div className="itg-kicker">новая глава</div>
            </Line>
            <Line delay={150}>
              <h2 className="itg-title">Дубай</h2>
            </Line>
            <Big value={dubai.dirhams} active={on} currency="AED" />
            <Line delay={550} className="itg-note">
              С {dateLabel(dubai.since)} обеды считаются ещё и{"\u00A0"}в
              {"\u00A0"}дирхамах: {dubai.orders}{" "}
              {plural(dubai.orders, "заказ", "заказа", "заказов")} и{" "}
              {dubai.dishes} {plural(dubai.dishes, "блюдо", "блюда", "блюд")} из
              {"\u00A0"}Deliveroo и{"\u00A0"}Talabat.
            </Line>
          </>
        ),
      });
    }

    list.push({
      tone: "finale",
      render: () => (
        <>
          <Line delay={0}>
            <h2 className="itg-title logo-gradient">Спасибо за{"\u00A0"}год</h2>
          </Line>
          <Line delay={250}>
            <p className="itg-lead">
              {n(facts.orders)}{" "}
              {plural(facts.orders, "обед", "обеда", "обедов")} на{"\u00A0"}
              {facts.people}{" "}
              {plural(facts.people, "человек", "человека", "человек")}
            </p>
          </Line>
          <Line delay={450}>
            <div className="itg-summary">
              <div>
                <b>{n(facts.dishes)}</b>
                <span>блюд</span>
              </div>
              <div>
                <b>{n(facts.restaurants)}</b>
                <span>ресторанов</span>
              </div>
              <div>
                <b>{n(facts.days)}</b>
                <span>дней с обедом</span>
              </div>
              {main && (
                <div>
                  <b>{fmt(main.food, main.currency)}</b>
                  <span>на еду</span>
                </div>
              )}
            </div>
          </Line>
          <Line delay={700} className="itg-actions">
            <Link href="/history" className="itg-button">
              Вся история заказов
            </Link>
            <button
              type="button"
              className="itg-button itg-button-ghost"
              onClick={() =>
                scroller.current?.scrollTo({ top: 0, behavior: "smooth" })
              }
            >
              Посмотреть ещё раз
            </button>
          </Line>
        </>
      ),
    });

    return list;
  }, [facts, main, second]);

  // --- Which screen is on, and how to move between them ---
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const index = Number((entry.target as HTMLElement).dataset.index);
            setActive(index);
            target.current = index;
          }
        }
      },
      { root, threshold: 0.6 }
    );
    root.querySelectorAll(".itg-slide").forEach((el, i) => {
      (el as HTMLElement).dataset.index = String(i);
      observer.observe(el);
    });
    return () => observer.disconnect();
  }, [slides.length]);

  const go = useCallback(
    (delta: number) => {
      const root = scroller.current;
      if (!root) return;
      const next = Math.min(
        slides.length - 1,
        Math.max(0, target.current + delta)
      );
      target.current = next;
      root.scrollTo({ top: next * root.clientHeight, behavior: "smooth" });
    },
    [slides.length]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown" || e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        go(1);
      }
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
        e.preventDefault();
        go(-1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  return (
    <div className="itg-root">
      <div className="itg-progress" aria-hidden>
        {slides.map((_, i) => (
          <span key={i} data-done={i <= active} />
        ))}
      </div>

      <div className="itg-scroller" ref={scroller}>
        {slides.map((slide, i) => (
          <Slide key={i} tone={slide.tone} active={i === active}>
            {slide.render(i === active)}
          </Slide>
        ))}
      </div>

      {/* Tap the right half to move on, the left half to go back */}
      <button
        type="button"
        className="itg-tap itg-tap-back"
        aria-label="Назад"
        onClick={() => go(-1)}
      />
      <button
        type="button"
        className="itg-tap itg-tap-next"
        aria-label="Дальше"
        onClick={() => go(1)}
      />
    </div>
  );
}
