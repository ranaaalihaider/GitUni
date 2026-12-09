"use server";
import { prisma } from "@/db/client";
export async function saveItem(name: string) { return prisma.item.create({ data: { name } }); }
