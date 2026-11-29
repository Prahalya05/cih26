declare const __BUILD_SHA__: string;
declare const __BUILD_TIME__: string;

export const BUILD_SHA: string = typeof __BUILD_SHA__ !== "undefined" ? __BUILD_SHA__ : "dev";
export const BUILD_TIME: string = typeof __BUILD_TIME__ !== "undefined" ? __BUILD_TIME__ : "";

export function formatBuildLabel(sha = BUILD_SHA, time = BUILD_TIME): string {
  const shortSha = sha ? sha.slice(0, 7) : "";
  const shortTime = time ? `${time.slice(0, 16).replace("T", " ")} UTC` : "";
  return [shortSha, shortTime].filter(Boolean).join(" · ") || "dev";
}
