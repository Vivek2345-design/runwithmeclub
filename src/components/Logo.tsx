import Image from "next/image";
import art from "@/assets/rwm-logo.png";
import { BRAND } from "@/lib/brand";

/** The club's logo. `size` is its height in pixels; the width follows the artwork. */
export function Logo({ size = 56 }: { size?: number }) {
  // Eager, because it sits at the top of every page.
  return <Image src={art} alt={BRAND} height={size} width={Math.round((size * art.width) / art.height)} loading="eager" className="shrink-0" />;
}
