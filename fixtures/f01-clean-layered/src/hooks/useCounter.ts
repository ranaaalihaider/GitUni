import { useState } from "react";
export function useCounter(init = 0) {
  const [n, setN] = useState(init);
  return { n, inc: () => setN((v) => v + 1) };
}
