import { notFound } from "next/navigation";
import { isDoor } from "@/lib/loginDoor";
import { LoginScreen } from "../LoginScreen";

/** A direct address for each way in (`/login/client`, `/login/courier`, `/login/dispatcher`), for links from the website. */
export default async function LoginDoorPage({ params }: { params: Promise<{ door: string }> }) {
  const { door } = await params;
  if (!isDoor(door)) notFound();
  return <LoginScreen door={door} />;
}
