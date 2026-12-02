import { HorrorLanding } from "@/components/HorrorLanding";

/**
 * The only route, `/` (Req 1.6). A Server Component that mounts the single
 * client root.
 *
 * Static entrance shell (design.md "Rendering and hydration strategy"): the
 * entrance is not duplicated here. HorrorLanding renders HauntedEntrance from
 * the stores' server snapshots (Phase `entrance`, Sound_Preference `unset`)
 * and reads no browser API while rendering, so Next.js prerenders the full
 * entrance HTML (wordmark, tagline, supporting line, Content_Warning,
 * Fiction_Notice, sound choices) into the static page for a fast LCP
 * (Req 1.3, 1.4, 17.1). Hydration then matches that HTML exactly and the
 * client takes over interactivity; a stored preference is restored after
 * mount (Req 12.10).
 */
export default function Home() {
  return <HorrorLanding />;
}
