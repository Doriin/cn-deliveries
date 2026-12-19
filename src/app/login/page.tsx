import { cookies } from "next/headers";
import { DOOR_COOKIE, isDoor } from "@/lib/loginDoor";
import { LoginScreen } from "./LoginScreen";

/** Opens on the way in this device used last; a first visit starts on "Client". */
export default async function LoginPage() {
  const last = (await cookies()).get(DOOR_COOKIE)?.value;
  return <LoginScreen door={isDoor(last) ? last : "client"} />;
}
