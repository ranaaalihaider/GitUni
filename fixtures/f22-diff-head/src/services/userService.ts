import { prisma } from "../db/db";
export function listUsers() { return prisma.user.findMany(); }
