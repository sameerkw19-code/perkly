import { redirect } from "next/navigation";
import { currentUser } from "../../../lib/server/page-session";
import ActivityView from "./activity-view";

export const dynamic = "force-dynamic";

// Owner page: per worker (who gave stamps, to whom, when) and per customer (stamps, rewards, who approved), by dates.
export default async function ActivityPage() {
  const user = await currentUser();
  if (!user) redirect("/login?next=/report/activity");
  return <ActivityView />;
}
