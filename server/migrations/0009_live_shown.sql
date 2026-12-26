-- Which classes are being shown a teacher's board, so that saving to it can tell them (server/src/liveRooms.ts). A row
-- is there only while the board is shown; it goes with the class or the board.
CREATE TABLE live_shown (
  class_id TEXT PRIMARY KEY REFERENCES classes (id) ON DELETE CASCADE,
  board_id TEXT NOT NULL REFERENCES boards (id) ON DELETE CASCADE,
  since INTEGER NOT NULL
) STRICT;

CREATE INDEX live_shown_board ON live_shown (board_id);
