import { cache } from "react";

// One instant per server render, so a layout and its page pass the same `now`
// to cache()d reads and share them.
export const requestNow = cache(() => new Date());
