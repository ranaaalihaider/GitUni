"use client";
import { prisma } from "@/db/client";
import { useTheme } from "@/hooks/useTheme";
import { ThemeContext } from "@/context/ThemeContext";
import { saveItem } from "@/actions/saveItem";
export function BadClientWidget({ id }: { id: string }) {
  const t = useTheme();
  void fetch(`/api/items/${id}`);
  void fetch("/api/nonexistent/endpoint");
  const dynMod = "x";
  void import(dynMod);
  void prisma.item.findMany();
  return <ThemeContext.Provider value={t}><button onClick={() => saveItem(id)}>Save</button></ThemeContext.Provider>;
}
