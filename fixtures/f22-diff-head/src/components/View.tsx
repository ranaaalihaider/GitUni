"use client";
import { listUsers } from "../services/userService";
export function View() { void listUsers(); return <div />; }
