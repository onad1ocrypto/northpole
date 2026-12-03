# Frostfront WebSocket protocol

Connect to the same-origin /ws endpoint. Each frame is one JSON object, up to 4096 characters. Tile IDs are integers 0–48 in row-major order, starting at A1. Seat IDs and resume tokens come from the server.

| Client type | Additional fields | Effect |
|---|---|---|
| solo | profile (browser-held random UUID), optional name | Immediately start a five-round solo match. |
| ready | ready (boolean) | Set private lobby readiness. The host initially counts as ready. |
| replay | matchId | Start another solo run after recording the previous result. |
| retryScore | matchId | Retry writing a completed score after a storage error. |
| create | name | Create a private lobby and take its first seat. |
| join | name, code | Join a lobby of up to four players. |
| resume | code, id, token | Reattach to a seat. A successful resume replaces any older socket. |
| start | none | Host starts with two to four connected, ready players. Disconnected lobby seats are released. |
| plan | round, rev, actions, matchId (solo) | Replace the entire private plan. rev must be the last acknowledged revision plus one. Each action has type and tile. Build also has building (bridge, beacon or workshop). |
| lock | round, rev, matchId (solo) | Commit the current acknowledged plan. An empty plan passes. |
| leave | none | Release a lobby seat or forfeit an active match. A socket disconnect alone preserves the seat. |

| Server type | Additional fields |
|---|---|
| session | code, id, token (private bearer credential) |
| state | mode (solo or private), matchId and submission for solo, code, you, host, phase (lobby, playing, results), deadline and serverTime (Unix milliseconds), seats, game, plan and revision (recipient only) |
| plan | round, revision, plan (private acknowledgement) |
| error | message describing a rejected request |
| expired | message indicating a room or seat is unavailable |
| left | none |

Public seats contain id, name, connected, left, ready and locked. The game contains round, weather, players, buildings indexed by tile, the last resolution log, finished and winners. Player state includes slot, position, inventory, score and delivery statistics. Frames never include another seat's token or queued actions.

Each planning window is 45 seconds. All locks or expiration resolve the latest accepted plans. The server runs slot one for every player, then slots two and three, rotating first seat each round. Actions invalidated by a conflict are skipped without charging resources. Disconnected players retain their accepted plans. Leaving forfeits the seat. A match ends after five rounds or, in private multiplayer, when only one eligible player remains. Ranking uses score, delivery points, completed deliveries, then remaining resource value (wood/candy 1, ice 2, gifts 3). Equal ranks share victory.

Rooms live in the current server process. Client credentials are tab-scoped. Clients automatically resume after a connection drop; a replaced server returns expired. Vacant rooms expire after ten minutes.

Solo clients submit plans. The server calculates the result and records it after round five. Leaving an unfinished run creates no ranking. A server-resolved fifth round records the result even when the player has disconnected. The server reports saving, saved or failed, and accepts a retry after a storage failure.

GET /api/leaderboard returns an entries array of up to 50 players, using their best completed solo result. Entries contain rank, name, score, deliveryPoints, deliveries and stock. Equal results share a rank. A browser retains a private profile across replays. Clearing its site data starts a new identity. The public HTTP route accepts no score writes. Netlify Blobs stores immutable match results with strong reads. Local development, preview and production contexts use separate rankings.
