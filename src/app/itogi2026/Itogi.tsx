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
import { formatMoney, roundIn } from "@/lib/money";
import type { NominationKey, Person, ReelCard, WrappedFacts } from "@/lib/itogi";
import { initial } from "@/lib/utils";

const MONTHS = [
  "январь", "февраль", "март", "апрель", "май", "июнь",
  "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь",
];
/** What each month looks like out of the office window */
const MONTH_ICONS = ["❄️", "🌨️", "🌱", "🌦️", "🌷", "☀️", "🏖️", "🍂", "🍁", "🌧️", "🧥", "🎄"];
const WEEKDAYS = [
  "воскресеньям", "понедельникам", "вторникам", "средам",
  "четвергам", "пятницам", "субботам",
];
const WEEK_SHORT = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
const ORDINALS = [
  "", "первый", "второй", "третий", "четвёртый", "пятый",
  "шестой", "седьмой", "восьмой", "девятый", "десятый",
];
/** A clock face for the hour of the deadline */
const CLOCKS = ["🕛", "🕐", "🕑", "🕒", "🕓", "🕔", "🕕", "🕖", "🕗", "🕘", "🕙", "🕚"];

/**
 * Russian typography: a preposition, a conjunction or any short word never
 * ends a line on its own, and a number never parts with what it counts.
 */
const GLUE =
  /(^|[\s(«„"—-])((?:[а-яёa-z]{1,2}|из|от|до|для|при|над|под|про|без|что|как|это|или|чем|его|её|их|ещё|уже)\.?)[ ]+/gi;
const nb = (text: string) =>
  tight(
    text
      .replace(GLUE, "$1$2\u00A0")
      .replace(GLUE, "$1$2\u00A0")
      .replace(/(\d)[ ]+(?=[^\s])/g, "$1\u00A0")
  );

/**
 * A sum is one word. Thousands are set with a thin space, which a browser may
 * break across lines, so here it becomes a narrow one that cannot.
 */
const tight = (text: string) => text.replace(/\u2009/g, "\u202F");

/** Money the way its currency is paid: whole roubles, dirhams with fils. */
const fmt = (value: number, currency: string) =>
  tight(formatMoney(roundIn(value, currency), currency));

const n = (value: number) =>
  new Intl.NumberFormat("ru-RU").format(Math.round(value));

const dateLabel = (date: Date) =>
  new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long" }).format(
    new Date(date)
  );

/**
 * The first name to put on a cover. Telegram names often open with an emoji
 * or a sticker, which is no name at all, so the first word with letters wins.
 */
const firstName = (name: string) =>
  name.split(/\s+/).find((word) => /\p{L}/u.test(word)) ?? name;

/** Place names as they were parsed, with a capital letter of their own. */
const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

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
  const text = currency ? fmt(shown, currency) : n(shown);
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

/**
 * The opening reel: every dish of the year flying past with the face that
 * ordered it, slow at first and then far too fast to read — three seconds in
 * all. The covers are loaded before it starts, so nothing stutters.
 */
function Reel({ cards, active }: { cards: ReelCard[]; active: boolean }) {
  const [index, setIndex] = useState(0);
  const [ready, setReady] = useState(false);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const started = useRef(false);

  // Each cover's moment, from slow to a blur, three seconds in total
  const schedule = useMemo(() => {
    const total = cards.length;
    const weights = Array.from(
      { length: total },
      (_, i) => Math.pow(1 - i / total, 2.2) + 0.12
    );
    const sum = weights.reduce((a, b) => a + b, 0);
    let t = 0;
    return weights.map((w) => (t += (w / sum) * 3000));
  }, [cards.length]);

  useEffect(() => {
    let alive = true;
    let left = cards.length;
    // Start anyway if some photo is slow: a blank screen is worse
    const timer = setTimeout(() => alive && setReady(true), 2500);
    for (const card of cards) {
      const img = new window.Image();
      const tick = () => {
        if (--left <= 0 && alive) {
          clearTimeout(timer);
          setReady(true);
        }
      };
      img.onload = tick;
      img.onerror = tick;
      img.src = card.image;
    }
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [cards]);

  // Plays when the screen arrives, and again whenever you come back to it
  useEffect(() => {
    if (!active) {
      started.current = false;
      setIndex(0);
      setRunning(false);
      setDone(false);
      return;
    }
    if (!ready || started.current) return;
    started.current = true;

    if (reduceMotion()) {
      setIndex(cards.length - 1);
      setDone(true);
      return;
    }

    setRunning(true);
    const from = performance.now();
    const last = schedule[schedule.length - 1];
    let raf = 0;
    const tick = (now: number) => {
      const elapsed = now - from;
      let i = 0;
      while (i < schedule.length - 1 && schedule[i] <= elapsed) i++;
      setIndex(i);
      if (elapsed < last) {
        raf = requestAnimationFrame(tick);
      } else {
        setRunning(false);
        setDone(true);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, ready, cards.length, schedule]);

  return (
    <>
      <div className="itg-reel" data-running={running}>
        {cards.map((card, i) => (
          <div
            key={`${card.image}-${i}`}
            className="itg-reel-card"
            data-on={i === index}
            style={{ ["--r" as string]: `${((i * 37) % 9) - 4}deg` }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="itg-reel-photo" src={card.image} alt="" />
            <div className="itg-reel-face">
              <Avatar person={card.person} size={28} />
              {/* A first name is all there is time to read at this speed */}
              <span className="itg-reel-name">{firstName(card.person.name)}</span>
            </div>
            <div className="itg-reel-dish">{card.dish}</div>
          </div>
        ))}
      </div>
      {!done && (
        <div className="itg-reel-count tabular-nums">
          {index + 1} / {cards.length}
        </div>
      )}
      {done && (
        <div className="itg-fade">
          <div className="itg-note">
            {nb("И это только те блюда, что попали в кадр.")}
          </div>
          <div className="itg-hint">
            <span className="itg-chevron" aria-hidden>
              ↓
            </span>
            листай
          </div>
        </div>
      )}
    </>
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

/** A fact with a symbol for it, the way the year actually felt. */
function Fact({
  icon,
  value,
  label,
  children,
}: {
  icon: string;
  value: React.ReactNode;
  label: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="itg-fact">
      <span className="itg-fact-icon" aria-hidden>
        {icon}
      </span>
      <div className="itg-fact-body">
        <span className="itg-fact-value">{value}</span>
        <span className="itg-fact-label">{nb(label)}</span>
        {children}
      </div>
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
  // A top ten has to fit the same screen a top five does
  const dense = rows.length > 8;
  return (
    <div className={`w-full text-left ${dense ? "space-y-1.5" : "space-y-2.5"}`}>
      {rows.map((row, i) => (
        <Line key={row.key} delay={startDelay + i * 80}>
          <div className={`flex items-center gap-2.5 ${dense ? "text-xs" : "text-sm"}`}>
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
                transitionDelay: `${startDelay + i * 80}ms`,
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
              {nb(
                "Год обедов в цифрах: кто что ел, кто за всех платил и сколько это стоило"
              )}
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

    // Every dish of the year, flying past with the face that ordered it
    const reel = facts.reel.slice(0, 44);
    if (reel.length >= 8) {
      list.push({
        tone: "reel",
        render: (on) => (
          <>
            <Line delay={0}>
              <div className="itg-kicker">год на тарелках</div>
            </Line>
            <Reel cards={reel} active={on} />
          </>
        ),
      });
    }

    const everyNth = facts.days
      ? Math.max(1, Math.round(facts.workdays / facts.days))
      : 0;
    list.push({
      tone: "days",
      render: (on) => (
        <>
          <Line delay={0}>
            <p className="itg-lead">{nb("Мы ели вместе")}</p>
          </Line>
          <Big value={facts.days} active={on} />
          <Line delay={400}>
            <p className="itg-lead">
              {plural(facts.days, "день", "дня", "дней")} в{"\u00A0"}году
            </p>
          </Line>
          <Line delay={700} className="itg-note">
            {nb(
              everyNth > 1
                ? `Примерно каждый ${ORDINALS[everyNth] ?? everyNth + "-й"} рабочий день — один заказ на всех.`
                : "Почти каждый рабочий день — один заказ на всех."
            )}
            {facts.longestStreak > 1 && (
              <>
                {" "}
                {nb(
                  `Самая длинная серия — ${facts.longestStreak} ${plural(
                    facts.longestStreak,
                    "день",
                    "дня",
                    "дней"
                  )} подряд.`
                )}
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
                <Fact
                  icon="📆"
                  value={`по ${WEEKDAYS[facts.busiestWeekday.weekday]}`}
                  label={`заказывали чаще всего — ${facts.busiestWeekday.orders} ${plural(
                    facts.busiestWeekday.orders,
                    "раз",
                    "раза",
                    "раз"
                  )}`}
                >
                  <div className="itg-week" aria-hidden>
                    {[1, 2, 3, 4, 5].map((day) => (
                      <span
                        key={day}
                        data-on={day === facts.busiestWeekday!.weekday}
                      >
                        {WEEK_SHORT[day]}
                      </span>
                    ))}
                  </div>
                </Fact>
              </Line>
            )}
            {facts.busiestMonth && (
              <Line delay={400}>
                <Fact
                  icon={MONTH_ICONS[facts.busiestMonth.month]}
                  value={MONTHS[facts.busiestMonth.month]}
                  label={`самый голодный месяц — ${facts.busiestMonth.orders} ${plural(
                    facts.busiestMonth.orders,
                    "заказ",
                    "заказа",
                    "заказов"
                  )}`}
                />
              </Line>
            )}
            {facts.favouriteTime && (
              <Line delay={600}>
                <Fact
                  icon={CLOCKS[Number(facts.favouriteTime.slice(0, 2)) % 12]}
                  value={facts.favouriteTime}
                  label="любимое время дедлайна: до этой минуты все успевали выбрать"
                />
              </Line>
            )}
          </>
        ),
      });
    }

    if (facts.choosing) {
      const { slowest, fastest } = facts.choosing;
      list.push({
        tone: "choosing",
        render: () => (
          <>
            <Line delay={0}>
              <p className="itg-lead">{nb("Как мы выбираем")}</p>
            </Line>
            <Line delay={200}>
              <Fact
                icon="🐢"
                value={`${slowest.minutes} ${plural(
                  slowest.minutes,
                  "минута",
                  "минуты",
                  "минут"
                )}`}
                label={`самый долгий выбор — ${dateLabel(slowest.date)}${
                  slowest.place ? `, ${capitalize(slowest.place)}` : ""
                }, ${slowest.people} ${plural(
                  slowest.people,
                  "человек",
                  "человека",
                  "человек"
                )}`}
              />
            </Line>
            <Line delay={450}>
              <Fact
                icon="⚡"
                value={`${fastest.minutes} ${plural(
                  fastest.minutes,
                  "минута",
                  "минуты",
                  "минут"
                )}`}
                label={`а быстрее всего собрались ${dateLabel(fastest.date)}${
                  fastest.place ? `, ${capitalize(fastest.place)}` : ""
                }`}
              />
            </Line>
            <Line delay={700} className="itg-note">
              {nb(
                "От «что берём?» до последнего «я готов» — так долго все решали, что заказать."
              )}
            </Line>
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
          <Line delay={500}>
            <div className="itg-summary" data-cols="3">
              <div>
                <b>{n(facts.uniqueDishes)}</b>
                <span>позиций меню</span>
              </div>
              <div>
                <b>{n(facts.restaurants)}</b>
                <span>
                  {plural(facts.restaurants, "ресторан", "ресторана", "ресторанов")}
                </span>
              </div>
              <div>
                <b>
                  {(facts.dishes / Math.max(1, facts.orders))
                    .toFixed(1)
                    .replace(".", ",")}
                </b>
                <span>блюда на заказ</span>
              </div>
            </div>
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
            {dish.image && (
              <Line delay={150}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="itg-dish-photo" src={dish.image} alt={dish.name} />
              </Line>
            )}
            <Line delay={250}>
              <div className="itg-headline">{dish.name}</div>
            </Line>
            <Big value={dish.count} active={on} suffix=" раз" />
            <Line delay={600} className="itg-note">
              {nb(
                `Его брали ${dish.fans} ${plural(
                  dish.fans,
                  "человек",
                  "человека",
                  "человек"
                )} — столько раз подряд не ошибаются.`
              )}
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
              <p className="itg-lead">{nb("Что мы ели весь год")}</p>
            </Line>
            <div className="mt-5 w-full">
              <Bars
                active={on}
                rows={facts.topDishes.slice(0, 10).map((d) => ({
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
              <p className="itg-lead">{nb("Самое дорогое блюдо года")}</p>
            </Line>
            <Line delay={200}>
              <div className="itg-headline">{d.name}</div>
            </Line>
            <Big value={d.price} active={on} currency={d.currency} />
            <Line delay={600} className="itg-note itg-person">
              <Avatar person={d.person} size={36} />
              <span>
                <b>{d.person.name}</b>
                <br />
                {dateLabel(d.date)}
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
              <p className="itg-lead">Топ мест</p>
            </Line>
            <Line delay={150} className="itg-note">
              {nb("Куда мы возвращались чаще всего")}
            </Line>
            <div className="mt-4 w-full">
              <Bars
                active={on}
                rows={facts.topPlaces.map((p) => ({
                  key: p.name,
                  label: capitalize(p.name),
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
              {nb(
                `Столько стоила еда за ${main.orders} ${plural(
                  main.orders,
                  "заказ",
                  "заказа",
                  "заказов"
                )} — без доставки и сборов.`
              )}
            </Line>
          </>
        ),
      });

      list.push({
        tone: "fees",
        render: (on) => (
          <>
            <Line delay={0}>
              <p className="itg-lead">{nb("Дань монополисту")}</p>
            </Line>
            <Big value={main.extras} active={on} currency={main.currency} />
            <Line delay={500} className="itg-note">
              {nb(
                `Доставка и сборы — столько мы отдали за то, чтобы не выходить из офиса. Это ${Math.round(
                  (main.extras / Math.max(1, main.food)) * 100
                )}% сверху к еде${
                  main.saved > 0
                    ? `, зато скидки отыграли ${fmt(main.saved, main.currency)}`
                    : ""
                }.`
              )}
            </Line>
          </>
        ),
      });

      if (facts.inflation) {
        const inf = facts.inflation;
        const up = inf.percent >= 0;
        list.push({
          tone: "inflation",
          render: (on) => (
            <>
              <Line delay={0}>
                <p className="itg-lead">
                  {nb(up ? "Обед подорожал на" : "Обед подешевел на")}
                </p>
              </Line>
              <Big value={Math.abs(inf.percent)} active={on} suffix="%" />
              <Line delay={500} className="itg-note">
                {nb(
                  `Блюдо в первых ${inf.sample} заказах года стоило ${fmt(
                    inf.first,
                    inf.currency
                  )}, в последних ${inf.sample} — ${fmt(
                    inf.last,
                    inf.currency
                  )}. С ${dateLabel(inf.fromDate)} по ${dateLabel(inf.toDate)}.`
                )}
              </Line>
            </>
          ),
        });
      }

      if (facts.thrifty) {
        const thrifty = facts.thrifty;
        const bill = main.biggestOrder;
        list.push({
          tone: "thrifty",
          render: (on) => (
            <>
              <Line delay={0}>
                <p className="itg-lead">{nb("Самый финансово грамотный")}</p>
              </Line>
              <Line delay={200}>
                <div className="itg-portrait">
                  <Avatar person={thrifty} size={88} />
                </div>
              </Line>
              <Line delay={350}>
                <div className="itg-headline">{thrifty.name}</div>
              </Line>
              <Big
                value={thrifty.perOrder}
                active={on}
                currency={thrifty.currency}
              />
              <Line delay={700} className="itg-note">
                {nb(
                  `В среднем за обед — меньше всех, и так ${thrifty.orders} ${plural(
                    thrifty.orders,
                    "раз",
                    "раза",
                    "раз"
                  )}.`
                )}
                {bill && (
                  <>
                    {" "}
                    {nb(
                      `Рекорд в другую сторону — самый дорогой обед года: ${fmt(
                        bill.amount,
                        main.currency
                      )} на ${bill.people} ${plural(
                        bill.people,
                        "человека",
                        "человека",
                        "человек"
                      )}, ${dateLabel(bill.date)}.`
                    )}
                  </>
                )}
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
              <p className="itg-lead">{nb("Кто сколько наел")}</p>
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

    if (facts.crowd) {
      const crowd = facts.crowd;
      list.push({
        tone: "crowd",
        render: (on) => (
          <>
            <Line delay={0}>
              <p className="itg-lead">{nb("Самый дружный обед")}</p>
            </Line>
            <Big
              value={crowd.people.length}
              active={on}
              suffix={`\u00A0${plural(
                crowd.people.length,
                "человек",
                "человека",
                "человек"
              )}`}
            />
            <Line delay={400}>
              <div className="itg-crowd">
                {crowd.people.map((person) => (
                  <figure key={person.id}>
                    <Avatar person={person} size={44} />
                    <figcaption>{firstName(person.name)}</figcaption>
                  </figure>
                ))}
              </div>
            </Line>
            <Line delay={700} className="itg-note">
              {nb(
                `${dateLabel(crowd.date)}${
                  crowd.place ? `, ${capitalize(crowd.place)}` : ""
                } — ${crowd.dishes} ${plural(
                  crowd.dishes,
                  "блюдо",
                  "блюда",
                  "блюд"
                )} в одной корзине.`
              )}
            </Line>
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
              {nb(
                `Столько ${plural(
                  feeder.orders,
                  "раз",
                  "раза",
                  "раз"
                )} заказ был оформлен и оплачен за всех — остальные переводили потом.`
              )}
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
              <p className="itg-lead">{nb("Вкусовые близнецы")}</p>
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
            <Big
              value={duo.sameDish}
              active={on}
              suffix={`\u00A0${plural(duo.sameDish, "раз", "раза", "раз")}`}
            />
            <Line delay={650} className="itg-note">
              {nb(
                `Столько раз они взяли одно и то же блюдо из одного меню в один день — чаще всех. Вместе обедали ${duo.orders} ${plural(
                  duo.orders,
                  "раз",
                  "раза",
                  "раз"
                )}.`
              )}
            </Line>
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
              {nb(
                `С ${dateLabel(
                  dubai.since
                )} обеды считаются ещё и в дирхамах: ${dubai.orders} ${plural(
                  dubai.orders,
                  "заказ",
                  "заказа",
                  "заказов"
                )} и ${dubai.dishes} ${plural(
                  dubai.dishes,
                  "блюдо",
                  "блюда",
                  "блюд"
                )} из Deliveroo и Talabat.`
              )}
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
              {n(facts.orders)}{"\u00A0"}
              {plural(facts.orders, "обед", "обеда", "обедов")} на{"\u00A0"}
              {facts.people}{"\u00A0"}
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
            <button
              type="button"
              className="itg-button"
              onClick={() =>
                scroller.current?.scrollTo({ top: 0, behavior: "smooth" })
              }
            >
              {nb("Посмотреть ещё раз")}
            </button>
          </Line>
        </>
      ),
    });

    return list;
  }, [facts, main]);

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
