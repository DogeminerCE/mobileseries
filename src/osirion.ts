const base = "https://fnapi.osirion.gg/v1/";
async function request(path: string, params: Record<string, string>) {
  const response = await fetch(base + path + "?" + new URLSearchParams(params));
  if (!response.ok) throw Error("Osirion " + response.status);
  const data = await response.json();
  if (data.success === false) throw Error("Osirion rejected request");
  return data;
}
export async function tournaments(region = "EU") {
  return (await request("tournaments", { includeHistoricData: "true", region }))
    .tournaments;
}
export function scoring(window: {
  scoreLocations: { isMain: boolean; scoringRules: unknown[] }[];
}) {
  return window.scoreLocations.find((l) => l.isMain)?.scoringRules;
}
export function leaderboard(
  leaderboardEventId: string,
  leaderboardEventWindowId: string,
) {
  return request("tournaments/leaderboard", {
    leaderboardEventId,
    leaderboardEventWindowId,
  });
}
