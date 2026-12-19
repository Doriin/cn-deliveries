import { Push } from "../Push";

export default function CashTemplate({ children }: { children: React.ReactNode }) {
  return <Push under={["/courier/cash/"]}>{children}</Push>;
}
