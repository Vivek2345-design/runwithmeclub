import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "RunWithMeClub - Run together. Get faster. Have fun.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The picture shown when a link to the site is shared. White, because the logo's lettering is orange. */
export default async function Image() {
  const logo = `data:image/png;base64,${(await readFile(join(process.cwd(), "src/assets/rwm-logo.png"))).toString("base64")}`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", background: "white", color: "#12161c" }}>
        <div style={{ display: "flex", flex: 1, flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 32 }}>
          <img src={logo} width={594} height={350} alt="" />
          <div style={{ display: "flex", fontSize: 52, fontWeight: 800 }}>Run together. Get faster. Have fun.</div>
        </div>
        <div style={{ display: "flex", width: "100%", justifyContent: "center", padding: "28px 0", fontSize: 30, color: "white", background: "linear-gradient(135deg,#f2541b,#a82f08 60%,#0f766e)" }}>Group runs · Coached plans · Monthly challenges</div>
      </div>
    ),
    size,
  );
}
