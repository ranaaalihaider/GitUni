"use client";
import { useState } from "react";
export function UserCard({ name, email }: { name: string; email: string }) {
  const [open, setOpen] = useState(false);
  return <div onClick={() => setOpen(!open)}>{name} ({email})</div>;
}
