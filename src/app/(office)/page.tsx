import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import { loadRecipientChanges, loadTakenToday } from "@/lib/claims";
import { loadReminders } from "@/lib/companyData";
import { loadDay } from "@/lib/day";
import { loadTodayFlow } from "@/lib/stats";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Live } from "@/components/home/Live";

/** The homepage: today, live. How the last days went is on Reports. */
export default async function HomePage() {
  const user = await requireUser(OFFICE_ROLES);
  const [day, flow, reminders, taken, recipients] = await Promise.all([loadDay(), loadTodayFlow(), loadReminders(user.role), loadTakenToday(), loadRecipientChanges()]);
  return (
    <div className="hm">
      <AutoRefresh seconds={30} />
      <Live day={day} flow={flow} reminders={reminders} taken={taken} recipients={recipients} />
    </div>
  );
}
