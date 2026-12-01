-- ============================================================
-- Restaurant Simulation App — Database Schema REFERENCE
-- Source: ISDS 4125 Project Data Dictionary (v1, 2026-10-30)
-- ============================================================
--
-- This file is a READ-ONLY REFERENCE of the schema as it stands after
-- migrations 0001 through 0006. It is NOT the initialization path.
-- Initialize or update a database with the migrations in db/migrations
-- (`npm run db:migrate` or `npm run db:init`); never run this file against
-- a database that already has migrations applied.
--
-- It is hand-maintained: when a new migration changes the schema, update
-- this file to match. The migrations are the source of truth and win on
-- any difference.
--
-- Not reproduced here: the data steps in the migrations (the 0003 row copy
-- and the 13-item MenuItem catalog insert, the 0005 duplicate cleanup) and
-- the 0003 table rebuild mechanics. Only the resulting structure is shown.
--
-- SQLite-specific notes:
--   · BOOLEAN fields stored as INTEGER (0 or 1); SQLite has no native boolean type.
--   · DECIMAL(n,m) fields stored as REAL (64-bit IEEE 754 float).
--     Financial rounding must be applied in the application layer before storage
--     to match FR.LST's printed precision.
--   · AUTOINCREMENT prevents primary key reuse on delete.
--   · D1 enforces foreign keys automatically.
--   · STRICT tables enforce the SQLite storage types declared below.
-- ============================================================

-- ── Simulation ownership (migration 0006) ────────────────────────────────────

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

-- ── Table 1: Team ─────────────────────────────────────────────────────────────

CREATE TABLE Team (
  TeamID      INTEGER PRIMARY KEY AUTOINCREMENT,
  TeamName    TEXT    NOT NULL,

  -- Firm identifier used by the legacy FORTRAN simulation (1–5 per supplied samples).
  -- Legacy/presentation firm assignment. Normal multi-simulation mappings are
  -- stored in SimulationTeam so this compatibility column remains unchanged.
  FirmNumber  INTEGER UNIQUE
) STRICT;

CREATE TABLE SimulationTeam (
  TeamID INTEGER PRIMARY KEY REFERENCES Team(TeamID) ON DELETE CASCADE,
  SimulationID INTEGER NOT NULL REFERENCES Simulation(SimulationID) ON DELETE RESTRICT,
  FirmNumber INTEGER CHECK (FirmNumber BETWEEN 1 AND 5),
  UNIQUE (SimulationID, FirmNumber)
) STRICT;
CREATE INDEX SimulationTeam_SimulationID ON SimulationTeam (SimulationID, TeamID);

-- ── Table 2: User ─────────────────────────────────────────────────────────────

CREATE TABLE User (
  UserID       INTEGER PRIMARY KEY AUTOINCREMENT,
  Email        TEXT    NOT NULL UNIQUE,

  -- Hashed password (scrypt). The plaintext password is never stored.
  PasswordHash TEXT    NOT NULL,

  -- Full name in a single field (as specified in the Data Dictionary).
  Name         TEXT    NOT NULL,

  -- 'student' or 'professor'. Application enforces the allowed values.
  Role         TEXT    NOT NULL CHECK(Role IN ('student', 'professor')),

  -- The student's team. NULL for professor accounts.
  -- Application enforces that every student has exactly one team.
  TeamID       INTEGER REFERENCES Team(TeamID)
) STRICT;

-- ── Table 3: TeamDecision ─────────────────────────────────────────────────────

CREATE TABLE TeamDecision (
  -- Composite primary key: one decision row per (team, round).
  TeamID      INTEGER NOT NULL REFERENCES Team(TeamID),
  RoundNumber INTEGER NOT NULL,

  -- NULL = decisions are a draft; ISO 8601 timestamp when the team submits.
  SubmittedAt TEXT,

  -- Operations: RFI input line fields (positions per Data Dictionary)
  StaffPerDay             REAL CHECK (StaffPerDay >= 0),    -- >= 0; first value on the Operations line
  HourlyCompensation      REAL CHECK (HourlyCompensation >= 0),    -- >= 0; second value
  AmenitiesPerOrder       REAL CHECK (AmenitiesPerOrder >= 0),    -- >= 0; third value
  EntertainmentBudget     INTEGER CHECK (EntertainmentBudget >= 0), -- >= 0; fourth value
  MaintenanceBudget       INTEGER CHECK (MaintenanceBudget >= 0), -- >= 0; fifth value

  -- Management info: three 0/1 report flags after the budgets.
  -- OPEN QUESTION OQ-3: exact field-to-report mapping not yet confirmed.
  ReportGuestSatisfaction INTEGER CHECK (ReportGuestSatisfaction IN (0, 1)), -- 0 or 1
  ReportFinancial         INTEGER CHECK (ReportFinancial IN (0, 1)), -- 0 or 1
  ReportProduct           INTEGER CHECK (ReportProduct IN (0, 1)), -- 0 or 1

  -- Finance: explicitly signed whole-dollar changes; values may be negative.
  TimeDepositChange          REAL, -- first value on the Finance line; application accepts integers only
  CertificateOfDepositChange REAL, -- second value; application accepts integers only
  NotePayableChange          REAL, -- third value; application accepts integers only

  -- Added by migration 0003: optimistic-locking token. A random UUID rewritten on every save; empty until the first save.
  Revision TEXT NOT NULL DEFAULT '',

  PRIMARY KEY (TeamID, RoundNumber)
) STRICT;

-- ── Table 4: MenuItem ─────────────────────────────────────────────────────────

-- Catalog of available menu items.
-- OPEN QUESTION OQ-4: complete item list and OQ-5: prep level options
-- must be confirmed before using an authoritative catalog (Phase 3).
CREATE TABLE MenuItem (
  MenuItemID    INTEGER PRIMARY KEY AUTOINCREMENT,

  -- Item name as it appears in the simulation files (e.g. 'STEAK', 'SALAD BOWL').
  -- Unique so it can serve as a stable reference.
  ItemName      TEXT NOT NULL UNIQUE,

  -- Unit of the portion size as printed in FR.LST: 'Gm.' for food, 'Cl.' for drinks.
  OrderSizeUnit TEXT NOT NULL CHECK (OrderSizeUnit IN ('Gm.', 'Cl.'))
) STRICT;

-- ── Table 5: MenuItemDecision (ordered slots, migration 0003) ─────────────────

CREATE TABLE MenuItemDecision (
  -- Composite primary key: one row per (team, round, slot).
  TeamID      INTEGER NOT NULL,
  RoundNumber INTEGER NOT NULL,
  SlotNumber  INTEGER NOT NULL CHECK (SlotNumber >= 1),
  MenuItemID  INTEGER NOT NULL REFERENCES MenuItem(MenuItemID),

  -- Decision fields (required; entered by students in Phase 3)
  PrepLevel         INTEGER NOT NULL CHECK (PrepLevel IN (1, 2, 3)), -- 1, 2, or 3 (plain integer as in RFI input)
  OrderSize         REAL    NOT NULL CHECK (OrderSize >= 0), -- grams (food) or centiliters (drinks); >= 0
  InternalPromotion INTEGER NOT NULL CHECK (InternalPromotion >= 0), -- whole dollars; >= 0
  SalesPrice        REAL    NOT NULL CHECK (SalesPrice >= 0), -- price per order; >= 0

  -- Result fields — NULL until FR.LST is imported for this round (Phase 5)
  CostOfGoodsSoldPct REAL,    -- COGS% as printed in FR.LST (stored as-is; not recomputed)
  OrdersSold         INTEGER, -- number of orders sold in the round
  TotalSales         REAL,    -- total sales for the item in dollars (stored as printed)

  PRIMARY KEY (TeamID, RoundNumber, SlotNumber),
  -- Composite foreign key ensures the (team, round) pair has a TeamDecision row.
  FOREIGN KEY (TeamID, RoundNumber) REFERENCES TeamDecision(TeamID, RoundNumber)
) STRICT;

-- Added by migration 0005: a team may enter the same item twice only with different preparations.
CREATE UNIQUE INDEX MenuItemDecisionUniqueItemPrep
  ON MenuItemDecision (TeamID, RoundNumber, MenuItemID, PrepLevel);

-- ── Table 6: TeamMetrics ──────────────────────────────────────────────────────

-- Aggregate results imported from FR.LST per (team, round).
-- Values are produced by the FORTRAN simulation; the application does not compute them.
-- Firm N in FR.LST is matched to a team through Team.FirmNumber.
CREATE TABLE TeamMetrics (
  -- Composite primary key: one result row per (team, round).
  TeamID      INTEGER NOT NULL REFERENCES Team(TeamID),
  RoundNumber INTEGER NOT NULL,

  -- SALES section of the income statement
  FoodSales     REAL NOT NULL,
  BeverageSales REAL NOT NULL,

  -- COST OF SALES section
  FoodCost      REAL NOT NULL,
  BeverageCost  REAL NOT NULL,

  -- Derived lines (stored as printed in FR.LST; not recomputed from other stored fields
  -- because each printed line is independently rounded and may differ by up to $2).
  OperatingProfit REAL NOT NULL,
  NetIncome       REAL NOT NULL,

  -- Statistics line printed above each firm's income statement in FR.LST
  FoodOrders            INTEGER NOT NULL,
  AvgDailyCustomerCount INTEGER NOT NULL,

  PRIMARY KEY (TeamID, RoundNumber)
) STRICT;

-- ── Migration 0002: authentication ────────────────────────────────────────────

-- Case-insensitive email identity.
CREATE UNIQUE INDEX User_Email_CaseInsensitive ON User (Email COLLATE NOCASE);

CREATE TABLE AuthSession (
  TokenHash TEXT PRIMARY KEY,
  UserID INTEGER NOT NULL REFERENCES User(UserID) ON DELETE CASCADE,
  ExpiresAt INTEGER NOT NULL
) STRICT;
CREATE INDEX AuthSession_UserID ON AuthSession (UserID);
CREATE INDEX AuthSession_ExpiresAt ON AuthSession (ExpiresAt);

CREATE TABLE LoginRateLimit (
  ClientHash TEXT PRIMARY KEY,
  ExpiresAt INTEGER NOT NULL,
  Attempts INTEGER NOT NULL
) STRICT;
CREATE INDEX LoginRateLimit_ExpiresAt ON LoginRateLimit (ExpiresAt);

-- ── Migration 0004: FR.LST import ─────────────────────────────────────────────

CREATE TABLE SimulationResultImport (
  RoundNumber INTEGER PRIMARY KEY,
  FileHash TEXT NOT NULL,
  TeamMapping TEXT NOT NULL,
  ImportedAt TEXT NOT NULL,
  WriteID TEXT NOT NULL
) STRICT;

-- Normal multi-simulation imports use this scoped table. The legacy table above
-- remains for presentation compatibility and migration 0006 mirrors its writes
-- into SimulationID 1 with insert/update/delete triggers.
CREATE TABLE SimulationResultImportScoped (
  SimulationID INTEGER NOT NULL REFERENCES Simulation(SimulationID) ON DELETE RESTRICT,
  RoundNumber INTEGER NOT NULL CHECK (RoundNumber BETWEEN 1 AND 7),
  FileHash TEXT NOT NULL,
  TeamMapping TEXT NOT NULL,
  ImportedAt TEXT NOT NULL,
  WriteID TEXT NOT NULL,
  PRIMARY KEY (SimulationID, RoundNumber)
) STRICT;

-- Printed output is independent of student choices, including the Q1 baseline.
CREATE TABLE MenuItemResult (
  TeamID INTEGER NOT NULL,
  RoundNumber INTEGER NOT NULL,
  ResultSlot INTEGER NOT NULL CHECK (ResultSlot BETWEEN 1 AND 10),
  MenuItemID INTEGER NOT NULL REFERENCES MenuItem(MenuItemID),
  PrepLevel INTEGER NOT NULL CHECK (PrepLevel BETWEEN 1 AND 3),
  DecisionSlot INTEGER,
  CostOfGoodsSoldPct REAL NOT NULL,
  OrdersSold INTEGER NOT NULL CHECK (OrdersSold >= 0),
  TotalSales REAL NOT NULL,
  PRIMARY KEY (TeamID, RoundNumber, ResultSlot),
  FOREIGN KEY (TeamID, RoundNumber) REFERENCES TeamMetrics(TeamID, RoundNumber),
  FOREIGN KEY (TeamID, RoundNumber, DecisionSlot)
    REFERENCES MenuItemDecision(TeamID, RoundNumber, SlotNumber)
) STRICT;
