"use client";
import { useEffect, useState } from "react";
/** Refresh deadline affordances while a vendor keeps the workspace open. */
export function useClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
