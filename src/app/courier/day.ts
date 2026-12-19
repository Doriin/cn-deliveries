import { cache } from "react";
import { courierTabs, loadCourierDay } from "@/lib/courierDay";

/** The courier's day, loaded once per request: the tab bar counts it and the screen shows it. */
export const getDay = cache(async (courierId: string) => {
  const day = await loadCourierDay(courierId);
  return { ...day, ...courierTabs(day.stops, day.routeOrder) };
});
