"use client";
import { prisma } from "../db/db";
export function View() { void prisma.user.findMany(); return <div />; }
