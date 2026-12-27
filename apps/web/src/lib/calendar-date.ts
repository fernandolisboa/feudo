import { z } from "zod";

export const MIN_CALENDAR_DATE = "2000-01-01";

export const calendarDateSchema = z.iso.date().refine((value) => value >= MIN_CALENDAR_DATE);
