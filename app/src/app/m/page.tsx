import { Shell } from "@/components/Shell";
import { MiniPayHome } from "./MiniPayHome";

export const metadata = { title: "Oluso" };

/** The one address every member opens in MiniPay. Same for everyone, every round. */
export default function MiniPayPage() {
  return (
    <Shell>
      <MiniPayHome />
    </Shell>
  );
}
