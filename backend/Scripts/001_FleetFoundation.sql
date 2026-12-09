-- Execute in the explicitly selected fleet DEVELOPMENT database only.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF SCHEMA_ID(N'fleet') IS NULL EXEC(N'CREATE SCHEMA fleet');
IF OBJECT_ID(N'fleet.Trackers',N'U') IS NULL
CREATE TABLE fleet.Trackers(
 ID int IDENTITY(1,1) NOT NULL CONSTRAINT PK_FleetTrackers PRIMARY KEY,
 Guid uniqueidentifier NOT NULL CONSTRAINT UQ_FleetTrackers_Guid UNIQUE,
 Imei varchar(20) NOT NULL CONSTRAINT UQ_FleetTrackers_Imei UNIQUE,
 Name nvarchar(256) NOT NULL, Model nvarchar(256) NULL, Device nvarchar(128) NULL,
 SubscriptionActive bit NULL, LastSeenUtc datetime2(3) NOT NULL
);
IF OBJECT_ID(N'fleet.Telemetry',N'U') IS NULL
BEGIN
 CREATE TABLE fleet.Telemetry(
  ID bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_FleetTelemetry PRIMARY KEY,
  TrackerID int NOT NULL CONSTRAINT FK_FleetTelemetry_Tracker REFERENCES fleet.Trackers(ID),
  TrackerTimeUtc datetime2(3) NOT NULL, ServerTimeUtc datetime2(3) NULL,
  Latitude float NULL, Longitude float NULL, SpeedKph float NULL, LocationValid bit NULL,
  ParametersJson nvarchar(max) NOT NULL, RetrievedAtUtc datetime2(3) NOT NULL,
  CONSTRAINT CK_FleetTelemetry_Lat CHECK(Latitude BETWEEN -90 AND 90),
  CONSTRAINT CK_FleetTelemetry_Lng CHECK(Longitude BETWEEN -180 AND 180),
  CONSTRAINT CK_FleetTelemetry_Speed CHECK(SpeedKph>=0),
  CONSTRAINT CK_FleetTelemetry_Params CHECK(ISJSON(ParametersJson)=1)
 );
 CREATE UNIQUE INDEX UX_FleetTelemetry_Tracker_Time ON fleet.Telemetry(TrackerID,TrackerTimeUtc);
END;
COMMIT TRANSACTION;
