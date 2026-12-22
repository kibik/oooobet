import { prisma } from "@/lib/prisma";
import { buildWrapped } from "@/lib/itogi";
import Itogi from "./Itogi";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Итоги 2026 — oooobet!",
  description: "Год обедов в цифрах: люди, блюда и чеки",
};

const YEAR = 2026;

export default async function ItogiPage() {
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

  return <Itogi facts={facts} />;
}
