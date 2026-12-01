-- Multi-simulation support for the normal application.
-- Simulation 1 is the migrated legacy/presentation simulation. Existing teams and
-- imports remain attached to it, and legacy import writes are mirrored through
-- triggers so the isolated presentation workflow keeps its established schema.
PRAGMA defer_foreign_keys = ON;

CREATE TABLE Simulation (
  SimulationID INTEGER PRIMARY KEY AUTOINCREMENT,
  ProfessorUserID INTEGER REFERENCES User(UserID) ON DELETE RESTRICT,
  SimulationName TEXT NOT NULL,
  TeamCount INTEGER NOT NULL CHECK (TeamCount BETWEEN 1 AND 5),
  RoundCount INTEGER NOT NULL CHECK (RoundCount BETWEEN 2 AND 7),
  CreatedAt TEXT NOT NULL,
  Status TEXT NOT NULL DEFAULT 'active' CHECK (Status IN ('active', 'archived'))
) STRICT;
CREATE INDEX Simulation_ProfessorUserID ON Simulation (ProfessorUserID, Status, CreatedAt);

INSERT INTO Simulation (
  SimulationID, ProfessorUserID, SimulationName, TeamCount, RoundCount, CreatedAt, Status
)
SELECT 1,
  (SELECT MIN(UserID) FROM User WHERE Role = 'professor'),
  'Legacy SampleSlice Simulation',
  5,
  7,
  '2026-11-30T00:00:00.000Z',
  'active';

CREATE TABLE TeamScoped (
  TeamID INTEGER PRIMARY KEY AUTOINCREMENT,
  TeamName TEXT NOT NULL,
  FirmNumber INTEGER CHECK (FirmNumber BETWEEN 1 AND 5),
  SimulationID INTEGER NOT NULL DEFAULT 1 REFERENCES Simulation(SimulationID) ON DELETE RESTRICT,
  UNIQUE (SimulationID, FirmNumber)
) STRICT;

INSERT INTO TeamScoped (TeamID, TeamName, FirmNumber, SimulationID)
SELECT TeamID, TeamName, FirmNumber, 1 FROM Team;

DROP TABLE Team;
ALTER TABLE TeamScoped RENAME TO Team;
CREATE INDEX Team_SimulationID ON Team (SimulationID, TeamName, TeamID);

-- The normal application uses this simulation-scoped import table. The original
-- table stays in place for the isolated presentation workflow and its snapshots.
CREATE TABLE SimulationResultImportScoped (
  SimulationID INTEGER NOT NULL REFERENCES Simulation(SimulationID) ON DELETE RESTRICT,
  RoundNumber INTEGER NOT NULL CHECK (RoundNumber BETWEEN 1 AND 7),
  FileHash TEXT NOT NULL,
  TeamMapping TEXT NOT NULL,
  ImportedAt TEXT NOT NULL,
  WriteID TEXT NOT NULL,
  PRIMARY KEY (SimulationID, RoundNumber)
) STRICT;

INSERT INTO SimulationResultImportScoped (
  SimulationID, RoundNumber, FileHash, TeamMapping, ImportedAt, WriteID
)
SELECT 1, RoundNumber, FileHash, TeamMapping, ImportedAt, WriteID
FROM SimulationResultImport;

CREATE TRIGGER SimulationResultImportLegacyInsert
AFTER INSERT ON SimulationResultImport
BEGIN
  INSERT INTO SimulationResultImportScoped (
    SimulationID, RoundNumber, FileHash, TeamMapping, ImportedAt, WriteID
  ) VALUES (1, NEW.RoundNumber, NEW.FileHash, NEW.TeamMapping, NEW.ImportedAt, NEW.WriteID)
  ON CONFLICT (SimulationID, RoundNumber) DO UPDATE SET
    FileHash = excluded.FileHash,
    TeamMapping = excluded.TeamMapping,
    ImportedAt = excluded.ImportedAt,
    WriteID = excluded.WriteID;
END;

CREATE TRIGGER SimulationResultImportLegacyUpdate
AFTER UPDATE ON SimulationResultImport
BEGIN
  DELETE FROM SimulationResultImportScoped
  WHERE SimulationID = 1 AND RoundNumber = OLD.RoundNumber;
  INSERT INTO SimulationResultImportScoped (
    SimulationID, RoundNumber, FileHash, TeamMapping, ImportedAt, WriteID
  ) VALUES (1, NEW.RoundNumber, NEW.FileHash, NEW.TeamMapping, NEW.ImportedAt, NEW.WriteID)
  ON CONFLICT (SimulationID, RoundNumber) DO UPDATE SET
    FileHash = excluded.FileHash,
    TeamMapping = excluded.TeamMapping,
    ImportedAt = excluded.ImportedAt,
    WriteID = excluded.WriteID;
END;

CREATE TRIGGER SimulationResultImportLegacyDelete
AFTER DELETE ON SimulationResultImport
BEGIN
  DELETE FROM SimulationResultImportScoped
  WHERE SimulationID = 1 AND RoundNumber = OLD.RoundNumber;
END;
