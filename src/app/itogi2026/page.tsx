import { prisma } from "@/lib/prisma";
import { buildWrapped } from "@/lib/itogi";
import Itogi from "./Itogi";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Итоги 2026 — oooobet!",
  description: "Год обедов в цифрах: люди, блюда и чеки",
};

const YEAR = 2026;

export default async function ItogiPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = (await searchParams) ?? {};
  // The year in Moscow time; Dubai orders of the same days fall inside it too.
  const from = new Date(Date.UTC(YEAR, 0, 1) - 3 * 3600_000);
  const to = new Date(Date.UTC(YEAR + 1, 0, 1) - 3 * 3600_000);

  const sessions = await prisma.orderSession.findMany({
    where: { createdAt: { gte: from, lt: to } },
    include: {
      admin: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          photoUrl: true,
          photoFileId: true,
        },
      },
      items: {
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              photoUrl: true,
              photoFileId: true,
            },
          },
        },
      },
      // Only what the opening reel needs: the dish photos of this order
      menuItems: {
        where: { imageUrl: { not: null } },
        select: { name: true, imageUrl: true },
      },
      participants: { select: { userId: true, readyAt: true } },
      payments: { select: { userId: true, createdAt: true } },
      reminders: {
        select: {
          userId: true,
          sentCount: true,
          createdAt: true,
          doneAt: true,
        },
      },
    },
  });

  const facts = buildWrapped(sessions, YEAR);

  // TEMPORARY: ?debug=pairs, to pick the pair fact from real numbers
  if (params.debug === "pairs") {
    const name = (u: { firstName: string; lastName: string | null }) =>
      [u.firstName, u.lastName].filter(Boolean).join(" ");
    const lunches = new Map<string, number>();
    const together = new Map<string, number>();
    const sameDish = new Map<string, number>();
    const labels = new Map<string, string>();
    for (const session of sessions) {
      const here = new Map<string, Set<string>>();
      for (const item of session.items) {
        const id = item.userId.toString();
        labels.set(id, name(item.user));
        if (!here.has(id)) here.set(id, new Set());
        here.get(id)!.add(item.dishName);
      }
      for (const id of here.keys()) lunches.set(id, (lunches.get(id) ?? 0) + 1);
      const ids = [...here.keys()].sort();
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          const key = `${ids[i]}|${ids[j]}`;
          together.set(key, (together.get(key) ?? 0) + 1);
          const shared = [...here.get(ids[i])!].filter((d) =>
            here.get(ids[j])!.has(d)
          ).length;
          if (shared) sameDish.set(key, (sameDish.get(key) ?? 0) + shared);
        }
      }
    }
    const rows = [...together.entries()].map(([key, n]) => {
      const [a, b] = key.split("|");
      const union = (lunches.get(a) ?? 0) + (lunches.get(b) ?? 0) - n;
      return {
        pair: `${labels.get(a)} + ${labels.get(b)}`,
        together: n,
        a: lunches.get(a) ?? 0,
        b: lunches.get(b) ?? 0,
        share: Math.round((n / union) * 100),
        sameDish: sameDish.get(key) ?? 0,
      };
    });
    const top = (by: (r: (typeof rows)[number]) => number) =>
      [...rows].sort((x, y) => by(y) - by(x)).slice(0, 8);
    return (
      <pre style={{ padding: 16, fontSize: 12, whiteSpace: "pre-wrap" }}>
        {JSON.stringify(
          {
            byCount: top((r) => r.together),
            byShare: top((r) => r.share),
            bySameDish: top((r) => r.sameDish),
          },
          null,
          1
        )}
      </pre>
    );
  }

  return <Itogi facts={facts} />;
}
