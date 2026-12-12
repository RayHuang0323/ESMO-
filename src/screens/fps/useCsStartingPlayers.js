import { useMemo } from "react";
import { useProfileStore } from "../../platform/profileStore.js";
import { toFpsRoster } from "../../battle/fps/fpsRoster.js";

// Resolve the exact five actors used by CsMatchScreen, including legacy lineup fallback.
export function useCsStartingPlayers() {
  const players = useProfileStore(s => s.players);
  const lineup = useProfileStore(s => s.csLineup);
  return useMemo(() => {
    const byId = new Map(players.map(player => [player.id, player]));
    return (toFpsRoster(players, lineup) ?? []).map(actor => byId.get(actor._gid));
  }, [players, lineup]);
}
