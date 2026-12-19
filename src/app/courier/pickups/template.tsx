import { Push } from "../Push";

export default function PickupsTemplate({ children }: { children: React.ReactNode }) {
  return <Push under={["/courier/pickups/"]}>{children}</Push>;
}
