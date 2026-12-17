CREATE TABLE IF NOT EXISTS online_players (id TEXT PRIMARY KEY, name TEXT NOT NULL, rating INTEGER NOT NULL DEFAULT 1200, games INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, last_created INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS online_rooms (id TEXT PRIMARY KEY, state TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL, queue_key TEXT, tournament_id TEXT, rated INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS online_queue ON online_rooms(queue_key, updated_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS online_tournament_games ON online_rooms(tournament_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS online_tournaments (id TEXT PRIMARY KEY, state TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL);

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS puzzle_battles (id TEXT PRIMARY KEY, state TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL);
