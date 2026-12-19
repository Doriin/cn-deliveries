import { Push } from "./Push";

export default function CourierTemplate({ children }: { children: React.ReactNode }) {
  return <Push under={["/courier/s/", "/courier/scan", "/courier/find"]}>{children}</Push>;
}
