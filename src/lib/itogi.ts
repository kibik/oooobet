/**
 * The year in lunches.
 *
 * Everything the /itogi2026 page shows is derived here, from the orders as
 * they were stored: no estimates, no sampling. Money never crosses currencies,
 * so roubles and dirhams get their own numbers; everything countable (dishes,
 * people, orders) is counted across both.
 */

import { money, type MoneyLike } from "@/lib/money";

/** The shape the page reads out of the database. */
export interface YearSession {
  id: string;
  url: string;
  placeName: string | null;
  placeSlug: string | null;
  currency: string;
  discountPercent: number;
  deliveryFee: MoneyLike;
  serviceFee: MoneyLike;
  deadlineAt: Date | null;
  createdAt: Date;
  adminId: bigint;
  admin: YearUser;
  items: Array<{
    userId: bigint;
    dishName: string;
    price: MoneyLike;
    options: string | null;
    user: YearUser;
  }>;
  /** The cached menu of this order, for the dish photos */
  menuItems: Array<{ name: string; imageUrl: string | null }>;
  participants: Array<{ userId: bigint; readyAt: Date }>;
  payments: Array<{ userId: bigint; createdAt: Date }>;
  reminders: Array<{
    userId: bigint;
    sentCount: number;
    createdAt: Date;
    doneAt: Date | null;
  }>;
}

export interface YearUser {
  id: bigint;
  firstName: string;
  lastName: string | null;
  photoUrl: string | null;
  photoFileId: string | null;
}

export interface Person {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export interface CurrencyMoney {
  currency: string;
  food: number;
  extras: number;
  orders: number;
  avgBill: number;
  biggestBill: {
    person: Person;
    amount: number;
    date: Date;
    place: string | null;
  } | null;
  biggestOrder: {
    amount: number;
    date: Date;
    place: string | null;
    people: number;
  } | null;
  saved: number;
}

export type NominationKey =
  | "mostDishes"
  | "explorer"
  | "loyal"
  | "fastest"
  | "quickPay"
  | "debtor";

export interface Nomination {
  key: NominationKey;
  person: Person;
  /** Dishes, orders, minutes or nudges, depending on the award */
  metric: number;
}

/** One order, measured from "what are we taking?" to the last "I'm done". */
export interface ChoiceRun {
  minutes: number;
  date: Date;
  place: string | null;
  people: number;
}

/** One cover of the opening reel: a dish photo with the face that ordered it. */
export interface ReelCard {
  image: string;
  dish: string;
  person: Person;
}

export interface WrappedFacts {
  year: number;
  orders: number;
  dishes: number;
  people: number;
  restaurants: number;
  days: number;
  /** Working days (Mon-Fri) between the first and the last order of the year */
  workdays: number;
  /** Dish photos with the faces that ordered them, shuffled */
  reel: ReelCard[];
  firstOrder: { date: Date; place: string | null } | null;
  lastOrder: { date: Date; place: string | null } | null;
  busiestMonth: { month: number; orders: number } | null;
  busiestWeekday: { weekday: number; orders: number } | null;
  favouriteTime: string | null;
  longestStreak: number;
  money: CurrencyMoney[];
  topDishes: Array<{ name: string; count: number }>;
  topPlaces: Array<{ name: string; orders: number }>;
  uniqueDishes: number;
  priciestDish: {
    name: string;
    price: number;
    currency: string;
    person: Person;
    date: Date;
  } | null;
  dishOfTheYear: {
    name: string;
    count: number;
    fans: number;
    image: string | null;
  } | null;
  /** Ate with everyone, spent the least per lunch */
  thrifty: (Person & { perOrder: number; orders: number; currency: string }) | null;
  /** What a lunch cost at the start of the year against the end of it */
  inflation: {
    currency: string;
    sample: number;
    first: number;
    last: number;
    percent: number;
    fromDate: Date;
    toDate: Date;
  } | null;
  /** How long it took everyone to choose, at its worst and at its best */
  choosing: {
    slowest: ChoiceRun;
    fastest: ChoiceRun;
  } | null;
  /** The lunch the most people sat down to */
  crowd: {
    people: Person[];
    date: Date;
    place: string | null;
    dishes: number;
  } | null;
  topEaters: Array<Person & { spent: number; dishes: number; orders: number }>;
  feeder: (Person & { orders: number }) | null;
  /** One award each, so the same person does not sweep the board */
  nominations: Nomination[];
  /** Two people who kept ordering the very same dish */
  duo: {
    a: Person;
    b: Person;
    /** Lunches they were both at */
    orders: number;
    /** Times they picked the same dish in the same order */
    sameDish: number;
  } | null;
  dubai: { since: Date; orders: number; dishes: number; dirhams: number } | null;
}

const personOf = (u: YearUser): Person => ({
  id: u.id.toString(),
  name: [u.firstName, u.lastName].filter(Boolean).join(" "),
  avatarUrl: u.photoUrl || (u.photoFileId ? `/api/avatar/${u.id}` : null),
});

/** Moscow for a rouble order, Dubai for a dirham one. Neither keeps DST. */
const offsetFor = (currency: string) => (currency === "RUB" ? 3 : 4);

/** The order's own wall clock, as a date shifted into its city's time. */
function localDate(at: Date, currency: string): Date {
  return new Date(at.getTime() + offsetFor(currency) * 3600_000);
}

/**
 * The restaurant's name, when the order kept one. The earliest orders stored
 * only a link, and a chart led by "eda.yandex.ru" would say nothing, so those
 * stay out of the counts instead of being guessed at.
 */
function placeLabel(session: {
  placeName: string | null;
  placeSlug: string | null;
}): string | null {
  if (session.placeName?.trim()) return session.placeName.trim();
  if (session.placeSlug) {
    const slug = session.placeSlug.replace(/[-_]+/g, " ").trim();
    if (slug && !/^https?/.test(slug)) return slug;
  }
  return null;
}

/** A different order every visit, so the reel never looks the same twice. */
function shuffle<T>(rows: T[]): T[] {
  const out = [...rows];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function top<T>(rows: T[], by: (row: T) => number): T | null {
  let best: T | null = null;
  for (const row of rows) if (!best || by(row) > by(best)) best = row;
  return best;
}

export function buildWrapped(
  sessions: YearSession[],
  year: number
): WrappedFacts {
  const dishCounts = new Map<string, number>();
  const dishFans = new Map<string, Set<string>>();
  const placeOrders = new Map<string, number>();
  const monthOrders = new Map<number, number>();
  const weekdayOrders = new Map<number, number>();
  const deadlineTimes = new Map<string, number>();
  const dayKeys = new Set<string>();
  const everyone = new Map<string, Person>();

  type Eater = Person & {
    spentByCurrency: Map<string, number>;
    ordersByCurrency: Map<string, Set<string>>;
    dishes: number;
    orders: Set<string>;
    unique: Set<string>;
  };
  const eaters = new Map<string, Eater>();
  const paidFor = new Map<string, { person: Person; orders: number }>();
  const readyMinutes = new Map<string, { person: Person; total: number; n: number }>();
  const nudges = new Map<string, { person: Person; nudges: number }>();
  const payMinutes = new Map<string, { person: Person; total: number; n: number }>();
  const pairs = new Map<
    string,
    { a: Person; b: Person; orders: number; sameDish: number }
  >();

  const byCurrency = new Map<
    string,
    {
      food: number;
      extras: number;
      orders: number;
      saved: number;
      bills: Array<{
        person: Person;
        amount: number;
        date: Date;
        place: string | null;
      }>;
      orderTotals: Array<{
        amount: number;
        date: Date;
        place: string | null;
        people: number;
      }>;
      /** What a dish cost in this order, kept in the order the year happened */
      dishPrices: Array<{ total: number; count: number; date: Date }>;
    }
  >();

  let dishes = 0;
  let priciest: WrappedFacts["priciestDish"] = null;
  const reel: ReelCard[] = [];
  const choiceRuns: ChoiceRun[] = [];
  let crowd: WrappedFacts["crowd"] = null;
  const seenCovers = new Set<string>();
  /** dish name -> a photo of it, from whichever menu cached one */
  const dishPhotos = new Map<string, string>();

  for (const session of sessions) {
    const currency = session.currency || "RUB";
    const place = placeLabel(session);
    const when = localDate(session.createdAt, currency);
    const discountMult = 1 - (session.discountPercent || 0) / 100;
    const photos = new Map<string, string>();
    for (const m of session.menuItems ?? []) {
      if (m.imageUrl) {
        photos.set(m.name, m.imageUrl);
        if (!dishPhotos.has(m.name)) dishPhotos.set(m.name, m.imageUrl);
      }
    }

    if (place) placeOrders.set(place, (placeOrders.get(place) || 0) + 1);
    monthOrders.set(when.getUTCMonth(), (monthOrders.get(when.getUTCMonth()) || 0) + 1);
    weekdayOrders.set(when.getUTCDay(), (weekdayOrders.get(when.getUTCDay()) || 0) + 1);
    dayKeys.add(when.toISOString().slice(0, 10));

    if (session.deadlineAt) {
      const d = localDate(session.deadlineAt, currency);
      const hhmm = `${String(d.getUTCHours()).padStart(2, "0")}:${String(
        d.getUTCMinutes()
      ).padStart(2, "0")}`;
      deadlineTimes.set(hhmm, (deadlineTimes.get(hhmm) || 0) + 1);
    }

    let bucket = byCurrency.get(currency);
    if (!bucket) {
      bucket = {
        food: 0,
        extras: 0,
        orders: 0,
        saved: 0,
        bills: [],
        orderTotals: [],
        dishPrices: [],
      };
      byCurrency.set(currency, bucket);
    }
    bucket.orders++;
    bucket.extras += money(session.deliveryFee) + money(session.serviceFee);

    // Who paid for everyone
    const admin = personOf(session.admin);
    everyone.set(admin.id, admin);
    const fed = paidFor.get(admin.id) ?? { person: admin, orders: 0 };
    fed.orders++;
    paidFor.set(admin.id, fed);

    // Dishes, and what each person spent in this order
    const spentHere = new Map<string, { person: Person; amount: number }>();
    const chosenHere = new Map<string, Set<string>>();
    for (const item of session.items) {
      const person = personOf(item.user);
      everyone.set(person.id, person);
      const price = money(item.price);
      const spent = price * discountMult;

      dishes++;
      bucket.food += spent;
      bucket.saved += price - spent;
      dishCounts.set(item.dishName, (dishCounts.get(item.dishName) || 0) + 1);
      let fans = dishFans.get(item.dishName);
      if (!fans) dishFans.set(item.dishName, (fans = new Set()));
      fans.add(person.id);

      if (!priciest || price > priciest.price) {
        priciest = {
          name: item.dishName,
          price,
          currency,
          person,
          date: session.createdAt,
        };
      }

      // One cover per dish-and-face, so the reel never repeats itself
      const photo = photos.get(item.dishName);
      if (photo) {
        const key = `${person.id}:${photo}`;
        if (!seenCovers.has(key)) {
          seenCovers.add(key);
          reel.push({ image: photo, dish: item.dishName, person });
        }
      }

      let eater = eaters.get(person.id);
      if (!eater) {
        eater = {
          ...person,
          spentByCurrency: new Map(),
          ordersByCurrency: new Map(),
          dishes: 0,
          orders: new Set(),
          unique: new Set(),
        };
        eaters.set(person.id, eater);
      }
      eater.dishes++;
      eater.orders.add(session.id);
      eater.unique.add(item.dishName);
      eater.spentByCurrency.set(
        currency,
        (eater.spentByCurrency.get(currency) || 0) + spent
      );
      let inCurrency = eater.ordersByCurrency.get(currency);
      if (!inCurrency) eater.ordersByCurrency.set(currency, (inCurrency = new Set()));
      inCurrency.add(session.id);

      const row = spentHere.get(person.id) ?? { person, amount: 0 };
      row.amount += spent;
      spentHere.set(person.id, row);
      let chosen = chosenHere.get(person.id);
      if (!chosen) chosenHere.set(person.id, (chosen = new Set()));
      chosen.add(item.dishName);
    }

    // Everyone's bill in this order, and the order's own total
    const heads = spentHere.size;
    const extraEach =
      heads > 0 ? (money(session.deliveryFee) + money(session.serviceFee)) / heads : 0;
    let orderTotal = 0;
    for (const row of spentHere.values()) {
      bucket.bills.push({
        person: row.person,
        amount: row.amount + extraEach,
        date: session.createdAt,
        place,
      });
      orderTotal += row.amount + extraEach;
    }
    if (heads > 0) {
      bucket.orderTotals.push({
        amount: orderTotal,
        date: session.createdAt,
        place,
        people: heads,
      });
    }
    if (session.items.length > 0) {
      bucket.dishPrices.push({
        total: session.items.reduce(
          (sum, item) => sum + money(item.price) * discountMult,
          0
        ),
        count: session.items.length,
        date: session.createdAt,
      });
    }

    // The lunch the most people sat down to
    if (!crowd || heads > crowd.people.length) {
      crowd = {
        people: [...spentHere.values()].map((row) => row.person),
        date: session.createdAt,
        place,
        dishes: session.items.length,
      };
    }

    // Who ate together
    const ids = [...spentHere.keys()].sort();
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const key = `${ids[i]}:${ids[j]}`;
        const pair = pairs.get(key) ?? {
          a: spentHere.get(ids[i])!.person,
          b: spentHere.get(ids[j])!.person,
          orders: 0,
          sameDish: 0,
        };
        pair.orders++;
        // Ordering the very same thing, in the same order, on the same day
        const mine = chosenHere.get(ids[i]);
        const theirs = chosenHere.get(ids[j]);
        if (mine && theirs) {
          for (const dish of mine) if (theirs.has(dish)) pair.sameDish++;
        }
        pairs.set(key, pair);
      }
    }

    // How long this order took to put together: from "what are we taking?"
    // to the last person saying they were done. Three heads at least, or a
    // lunch for two would take every record.
    if (session.participants.length >= 3) {
      const lastReady = Math.max(
        ...session.participants.map((p) => p.readyAt.getTime())
      );
      const minutes = (lastReady - session.createdAt.getTime()) / 60000;
      if (minutes > 0 && minutes < 360) {
        choiceRuns.push({
          minutes: Math.round(minutes),
          date: session.createdAt,
          place,
          people: session.participants.length,
        });
      }
    }

    // How quickly people said they were done choosing
    for (const p of session.participants) {
      const person = everyone.get(p.userId.toString());
      if (!person) continue;
      const minutes = (p.readyAt.getTime() - session.createdAt.getTime()) / 60000;
      if (minutes < 0 || minutes > 240) continue;
      const row = readyMinutes.get(person.id) ?? { person, total: 0, n: 0 };
      row.total += minutes;
      row.n++;
      readyMinutes.set(person.id, row);
    }

    // Nudges, and how long the transfer took after the order was placed
    for (const reminder of session.reminders) {
      const person = everyone.get(reminder.userId.toString());
      if (!person) continue;
      if (reminder.sentCount > 0) {
        const row = nudges.get(person.id) ?? { person, nudges: 0 };
        row.nudges += reminder.sentCount;
        nudges.set(person.id, row);
      }
      if (reminder.doneAt) {
        const minutes =
          (reminder.doneAt.getTime() - reminder.createdAt.getTime()) / 60000;
        if (minutes >= 0 && minutes < 60 * 24 * 7) {
          const row = payMinutes.get(person.id) ?? { person, total: 0, n: 0 };
          row.total += minutes;
          row.n++;
          payMinutes.set(person.id, row);
        }
      }
    }
  }

  // --- What a lunch cost then against now ---
  // The first five orders of the year against the last five, in the currency
  // most of them were paid in. Five, because a single cheap Tuesday would
  // otherwise pass for a trend.
  //
  // The measure is the price of one dish, not of one person's bill: in the
  // earliest orders one person typed in the whole office basket, so a bill
  // per head there says more about who was at the keyboard than about prices.
  const SAMPLE = 5;
  const mainBucket = [...byCurrency.entries()].sort(
    (a, b) => b[1].orders - a[1].orders
  )[0];
  let inflation: WrappedFacts["inflation"] = null;
  if (mainBucket && mainBucket[1].dishPrices.length >= SAMPLE * 2) {
    const rows = [...mainBucket[1].dishPrices].sort(
      (a, b) => a.date.getTime() - b.date.getTime()
    );
    const mean = (xs: typeof rows) =>
      xs.reduce((sum, x) => sum + x.total, 0) /
      xs.reduce((sum, x) => sum + x.count, 0);
    const head = rows.slice(0, SAMPLE);
    const tail = rows.slice(-SAMPLE);
    const first = mean(head);
    const last = mean(tail);
    inflation = {
      currency: mainBucket[0],
      sample: SAMPLE,
      first,
      last,
      percent: first > 0 ? ((last - first) / first) * 100 : 0,
      fromDate: head[0].date,
      toDate: tail[tail.length - 1].date,
    };
  }

  // --- Money, per currency, biggest first ---
  const moneyRows: CurrencyMoney[] = [...byCurrency.entries()]
    .map(([currency, b]) => ({
      currency,
      food: b.food,
      extras: b.extras,
      orders: b.orders,
      saved: b.saved,
      avgBill: b.bills.length
        ? b.bills.reduce((s, x) => s + x.amount, 0) / b.bills.length
        : 0,
      biggestBill: top(b.bills, (x) => x.amount),
      // A lunch for the team, not an early order one person typed in alone
      biggestOrder:
        top(
          b.orderTotals.filter((x) => x.people >= 3),
          (x) => x.amount
        ) ?? top(b.orderTotals, (x) => x.amount),
    }))
    .sort((a, b) => b.orders - a.orders);

  // --- People ---
  const eaterRows = [...eaters.values()];
  const mainCurrency = moneyRows[0]?.currency ?? "RUB";
  const topEaters = eaterRows
    .map((e) => ({
      id: e.id,
      name: e.name,
      avatarUrl: e.avatarUrl,
      spent: e.spentByCurrency.get(mainCurrency) ?? 0,
      dishes: e.dishes,
      orders: e.orders.size,
    }))
    .sort((a, b) => b.spent - a.spent)
    .slice(0, 8);

  // Ate with everyone yet spent the least per lunch. Needs enough lunches to
  // be a habit rather than one cheap visit, and only counts the main currency.
  const regular = Math.max(3, Math.round(sessions.length * 0.15));
  const thriftyRow = eaterRows
    .map((e) => {
      const spent = e.spentByCurrency.get(mainCurrency) ?? 0;
      const orders = e.ordersByCurrency.get(mainCurrency)?.size ?? 0;
      return { person: e as Person, spent, orders, perOrder: spent / (orders || 1) };
    })
    .filter((r) => r.orders >= regular && r.spent > 0)
    .sort((a, b) => a.perOrder - b.perOrder)[0];

  const biggestEater =
    [...eaterRows].sort((a, b) => b.dishes - a.dishes)[0]?.id ?? "";

  const feederRow = top([...paidFor.values()], (r) => r.orders);
  // The pair of the year is about taste, not attendance: how often two people
  // picked the very same dish out of the same menu. Counting lunches together
  // instead would always name whoever is at every lunch, paired with the
  // runner-up — and that person already has a screen of their own.
  const duoRow = (() => {
    const ranked = [...pairs.values()].sort((x, y) => y.sameDish - x.sameDish);
    const withoutTheRegular = ranked.filter(
      (pair) => pair.a.id !== biggestEater && pair.b.id !== biggestEater
    );
    const best = withoutTheRegular[0] ?? ranked[0];
    return best && best.sameDish >= 3 ? best : null;
  })();

  // Every award has its own ranking; the winner of one steps aside in the
  // rest, so six awards find six people whenever there are six to find.
  const ranked: Record<NominationKey, Array<{ person: Person; metric: number }>> = {
    mostDishes: eaterRows
      .map((e) => ({ person: e as Person, metric: e.dishes }))
      .sort((a, b) => b.metric - a.metric),
    explorer: eaterRows
      .map((e) => ({ person: e as Person, metric: e.unique.size }))
      .sort((a, b) => b.metric - a.metric),
    loyal: eaterRows
      .map((e) => ({ person: e as Person, metric: e.orders.size }))
      .sort((a, b) => b.metric - a.metric),
    fastest: [...readyMinutes.values()]
      .filter((r) => r.n >= 3)
      .map((r) => ({ person: r.person, metric: Math.round(r.total / r.n) }))
      .sort((a, b) => a.metric - b.metric),
    quickPay: [...payMinutes.values()]
      .filter((r) => r.n >= 2)
      .map((r) => ({ person: r.person, metric: Math.round(r.total / r.n) }))
      .sort((a, b) => a.metric - b.metric),
    debtor: [...nudges.values()]
      .map((r) => ({ person: r.person, metric: r.nudges }))
      .sort((a, b) => b.metric - a.metric),
  };

  const order: NominationKey[] = [
    "mostDishes",
    "explorer",
    "loyal",
    "fastest",
    "quickPay",
    "debtor",
  ];
  const taken = new Set<string>([feederRow?.person.id ?? ""]);
  const nominations: Nomination[] = [];
  for (const key of order) {
    const row =
      ranked[key].find((c) => !taken.has(c.person.id)) ?? ranked[key][0];
    if (!row || row.metric <= 0) continue;
    taken.add(row.person.id);
    nominations.push({ key, person: row.person, metric: row.metric });
  }

  // --- Days in a row with lunch ---
  const sortedDays = [...dayKeys].sort();
  let streak = sortedDays.length ? 1 : 0;
  let run = streak;
  for (let i = 1; i < sortedDays.length; i++) {
    const prev = new Date(sortedDays[i - 1] + "T00:00:00Z").getTime();
    const cur = new Date(sortedDays[i] + "T00:00:00Z").getTime();
    run = cur - prev === 86400000 ? run + 1 : 1;
    if (run > streak) streak = run;
  }

  let workdays = 0;
  if (sortedDays.length) {
    const from = new Date(sortedDays[0] + "T00:00:00Z").getTime();
    const till = new Date(sortedDays[sortedDays.length - 1] + "T00:00:00Z").getTime();
    for (let t = from; t <= till; t += 86400000) {
      const day = new Date(t).getUTCDay();
      if (day >= 1 && day <= 5) workdays++;
    }
  }

  const sortedByDate = [...sessions].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime()
  );
  const first = sortedByDate[0];
  const last = sortedByDate[sortedByDate.length - 1];

  const dishList = [...dishCounts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
  const dish = dishList[0];

  const dubaiSessions = sessions.filter((s) => (s.currency || "RUB") !== "RUB");
  const dubaiFirst = [...dubaiSessions].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime()
  )[0];

  return {
    year,
    orders: sessions.length,
    dishes,
    people: everyone.size,
    restaurants: placeOrders.size,
    days: dayKeys.size,
    workdays,
    reel: shuffle(reel),
    firstOrder: first
      ? { date: first.createdAt, place: placeLabel(first) }
      : null,
    lastOrder: last ? { date: last.createdAt, place: placeLabel(last) } : null,
    busiestMonth: top(
      [...monthOrders.entries()].map(([month, orders]) => ({ month, orders })),
      (m) => m.orders
    ),
    busiestWeekday: top(
      [...weekdayOrders.entries()].map(([weekday, orders]) => ({
        weekday,
        orders,
      })),
      (d) => d.orders
    ),
    favouriteTime:
      top(
        [...deadlineTimes.entries()].map(([time, n]) => ({ time, n })),
        (t) => t.n
      )?.time ?? null,
    longestStreak: streak,
    money: moneyRows,
    topDishes: dishList.slice(0, 10),
    topPlaces: [...placeOrders.entries()]
      .map(([name, orders]) => ({ name, orders }))
      .sort((a, b) => b.orders - a.orders)
      .slice(0, 6),
    uniqueDishes: dishCounts.size,
    priciestDish: priciest,
    dishOfTheYear: dish
      ? {
          name: dish.name,
          count: dish.count,
          fans: dishFans.get(dish.name)?.size ?? 0,
          image: dishPhotos.get(dish.name) ?? null,
        }
      : null,
    topEaters,
    feeder: feederRow ? { ...feederRow.person, orders: feederRow.orders } : null,
    inflation,
    choosing: choiceRuns.length
      ? {
          slowest: choiceRuns.reduce((a, b) => (b.minutes > a.minutes ? b : a)),
          fastest: choiceRuns.reduce((a, b) => (b.minutes < a.minutes ? b : a)),
        }
      : null,
    crowd: crowd && crowd.people.length > 1 ? crowd : null,
    thrifty: thriftyRow
      ? {
          ...thriftyRow.person,
          perOrder: thriftyRow.perOrder,
          orders: thriftyRow.orders,
          currency: mainCurrency,
        }
      : null,
    nominations,
    duo: duoRow,
    dubai: dubaiFirst
      ? {
          since: dubaiFirst.createdAt,
          orders: dubaiSessions.length,
          dishes: dubaiSessions.reduce((s, x) => s + x.items.length, 0),
          dirhams: dubaiSessions.reduce(
            (sum, s) =>
              sum +
              s.items.reduce((t, i) => t + money(i.price), 0) *
                (1 - (s.discountPercent || 0) / 100),
            0
          ),
        }
      : null,
  };
}
