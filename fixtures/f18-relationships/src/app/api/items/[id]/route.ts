import { z } from "zod";
import { prisma } from "@/db/client";
const S = z.object({ id: z.string() });
export async function GET(req: Request) {
  const parsed = S.parse({ id: req.url });
  return prisma.item.findUnique({ where: { id: parsed.id } });
}
