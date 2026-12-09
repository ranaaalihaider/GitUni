import { computeOrderTotal } from "./dupA";
export function messy(a: any, b: number, c: number, d: number, e: number) {
  // @ts-ignore testing hygiene
  const x = a!.value;
  let sum = 0;
  if (b > 0) {
    if (c > 0) {
      if (d > 0) {
        if (e > 0) {
          if (x > 0) { sum += b + c + d + e; }
        }
      }
    }
  }
  for (let i = 0; i < 5; i++) { sum += i % 2 === 0 ? i : -i; }
  switch (b) {
    case 1: return sum + 1;
    case 2: return sum + 2;
    case 3: return sum + 3;
    case 4: return sum + 4;
    default: return sum;
  }
}
export class SplitResponsibility {
  private x = 1;
  private y = 2;
  readX() { return this.x; }
  incX() { this.x += 1; }
  readY() { return this.y; }
  incY() { this.y += 1; }
}
