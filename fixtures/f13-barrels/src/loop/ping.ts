import { ping as selfPing } from "./index";
export function ping(n: number): number { return n > 0 ? selfPing(n - 1) : 0; }
