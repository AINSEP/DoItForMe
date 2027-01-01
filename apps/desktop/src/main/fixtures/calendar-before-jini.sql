-- Made-up events saved by the app as it was before Calendar events moved to Jini's store: written by running
-- that version's own commands and Trash (main at e9958d3), then dumped. Do not edit by hand.
CREATE TABLE trash_items (
    id TEXT PRIMARY KEY, collection TEXT NOT NULL, record_id TEXT NOT NULL, kind TEXT NOT NULL,
    title TEXT NOT NULL, slug TEXT, deleted_at INTEGER NOT NULL, purge_at INTEGER, snapshot TEXT
  ) STRICT;
CREATE TABLE trash_audit (
    id TEXT PRIMARY KEY, record_id TEXT NOT NULL, kind TEXT NOT NULL, deleted_at INTEGER NOT NULL, deleted_by TEXT NOT NULL
  ) STRICT;
CREATE TABLE "difm_calendar_migrations" ("id" text primary key, "checksum" text not null, "applied_at" text not null);
CREATE TABLE difm_calendar_events (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL,
    all_day INTEGER NOT NULL, time_zone TEXT, location TEXT, notes TEXT,
    updated INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE TABLE difm_calendar_visibility (
    source TEXT PRIMARY KEY CHECK (source IN ('task', 'event', 'schedule')),
    visible INTEGER NOT NULL CHECK (visible IN (0, 1))
  ) STRICT;
CREATE TABLE "difm_route_slug_migrations" ("id" text primary key, "checksum" text not null, "applied_at" text not null);
CREATE TABLE route_record_slugs (
    family TEXT NOT NULL, id TEXT NOT NULL, slug TEXT NOT NULL, base TEXT NOT NULL,
    PRIMARY KEY (family, id)
  ) STRICT;
CREATE TABLE route_slug_aliases (
    family TEXT NOT NULL, slug TEXT NOT NULL, id TEXT NOT NULL,
    PRIMARY KEY (family, slug)
  ) STRICT;
CREATE TABLE route_slug_changes (
    seq INTEGER PRIMARY KEY, family TEXT NOT NULL, id TEXT NOT NULL, title TEXT, deleted INTEGER NOT NULL
  ) STRICT;
CREATE TABLE route_slug_sources (family TEXT PRIMARY KEY) STRICT;
INSERT INTO "trash_items" VALUES ('91c04f99-ada0-4672-ba2c-53a6ca3ad72a','calendarEvent','6314aac4-480d-483f-b80e-83b0792b441d','Calendar event','In the Trash',NULL,1798341332323,NULL,NULL);
INSERT INTO "trash_items" VALUES ('79bad2ba-3907-4eaa-9109-db5ddea8cdb0','calendarEvent','533cc38c-8af7-4f09-a1a6-1d1f1be0c87a','Calendar event','All-day in the Trash',NULL,1798341332326,NULL,NULL);
INSERT INTO "trash_audit" VALUES ('91c04f99-ada0-4672-ba2c-53a6ca3ad72a','6314aac4-480d-483f-b80e-83b0792b441d','Calendar event',1798341332323,'{"actor":"user","turn":"e90c3b00-d989-418b-8188-850fa8afd6e7","operationId":"8bed6056-698c-473f-bcbb-d055315c3869"}');
INSERT INTO "trash_audit" VALUES ('79bad2ba-3907-4eaa-9109-db5ddea8cdb0','533cc38c-8af7-4f09-a1a6-1d1f1be0c87a','Calendar event',1798341332326,'{"actor":"user","turn":"d8b9f8a0-fb20-4884-8e18-1afdafd142bf","operationId":"9a8fdf04-5a5c-4856-b0f9-b404eb3826e8"}');
INSERT INTO "trash_audit" VALUES ('d58f64c5-5580-4195-996f-689a5929d946','a7f97427-3c6f-4e14-acbc-6a56423ddaa6','Calendar event',1798341332331,'{"actor":"user","turn":"be33f892-249a-402b-9a9d-12d0f19704cb","operationId":"9b680f9a-0cd7-47bf-8281-9c64b078c1f4"}');
INSERT INTO "trash_audit" VALUES ('9f635133-1f0b-40be-95b6-8150ca26a414','5553028b-4a1c-428b-8016-e1b4833c6e0e','Calendar event',1798341332336,'{"actor":"user","turn":"d34ad82f-74c9-47db-ab75-2acf752a12f8","operationId":"b74909ad-e2ac-421b-9b20-dee6684dad37"}');
INSERT INTO "difm_calendar_migrations" VALUES ('0001_events','7d3691852df2ff25083ba033573d54b4a4336418c19a2bcc68b7b899e1552cbf','2026-12-27T03:15:32.245Z');
INSERT INTO "difm_calendar_migrations" VALUES ('0002_local_events_only','f55d146550687b4626afab4952c1d706e1563048daed496f790fd2819e3302f7','2026-12-27T03:15:32.249Z');
INSERT INTO "difm_calendar_migrations" VALUES ('0003_source_visibility','ebf3dcca1c7b4c25f06c49faaa3a3c4fda150d98e0d5a8f3909ee4ddc10d7de4','2026-12-27T03:15:32.249Z');
INSERT INTO "difm_calendar_events" VALUES ('d548a041-5178-475b-aeda-dadc374084c6','Design review (moved)','2026-05-04T09:00:00.000Z','2026-05-04T10:00:00.000Z',0,'Europe/Berlin','Room 4','Bring the sample
and the ''spare''',1798341332292,0);
INSERT INTO "difm_calendar_events" VALUES ('0949f950-20ab-4cb3-b0a3-bb479ae84abe','Offsite','2026-05-04','2026-05-06',1,'Europe/Berlin',NULL,NULL,1798341332294,0);
INSERT INTO "difm_calendar_events" VALUES ('76ba27fd-4a0b-4133-9f56-60240daeb181','Public holiday','2026-05-04','2026-05-05',1,'Europe/Berlin',NULL,'Office closed',1798341332300,0);
INSERT INTO "difm_calendar_events" VALUES ('8e528e5e-a2dd-4c8c-9801-402feeacc0af','Call abroad','2026-05-04T14:00:00+09:00','2026-05-04T06:00:00.000Z',0,'Asia/Tokyo',NULL,NULL,1798341332343,0);
INSERT INTO "difm_calendar_events" VALUES ('97bbbf20-37ff-49df-aebc-53d4385492de','Offset zone','2026-05-04T16:00:00+02:00','2026-05-04T15:00:00.000Z',0,'+02:00',NULL,NULL,1798341332304,0);
INSERT INTO "difm_calendar_events" VALUES ('25bb86e3-6d26-439e-ba0b-4f820a722f51','Workshop','2026-05-04','2026-05-05',1,'Europe/Berlin',NULL,NULL,1798341332311,0);
INSERT INTO "difm_calendar_events" VALUES ('c5c3197e-37bc-481c-83ae-7b56f6bb4a7d','Cleared details','2026-05-04T15:00:00.000Z','2026-05-04T16:00:00.000Z',0,'Europe/Berlin',NULL,NULL,1798341332317,0);
INSERT INTO "difm_calendar_events" VALUES ('6314aac4-480d-483f-b80e-83b0792b441d','In the Trash','2026-05-04T10:00:00.000Z','2026-05-04T11:00:00.000Z',0,'Europe/Berlin',NULL,'Keep me',1798341332323,1);
INSERT INTO "difm_calendar_events" VALUES ('533cc38c-8af7-4f09-a1a6-1d1f1be0c87a','All-day in the Trash','2026-05-04','2026-05-05',1,'Europe/Berlin',NULL,NULL,1798341332326,1);
INSERT INTO "difm_calendar_events" VALUES ('a7f97427-3c6f-4e14-acbc-6a56423ddaa6','Taken back out of the Trash','2026-05-04T11:00:00.000Z','2026-05-04T12:00:00.000Z',0,'Europe/Berlin',NULL,NULL,1798341332332,0);
INSERT INTO "difm_calendar_visibility" VALUES ('task',0);
INSERT INTO "difm_route_slug_migrations" VALUES ('0001_route_slug_index','5666c8240b494695a01a33ff3eb39208fc890b18f317a3db85c4b86634e7fa00','2026-12-27T03:15:32.264Z');
INSERT INTO "difm_route_slug_migrations" VALUES ('0002_route_slug_alias_owner','3bdc0bb966ed219c18bc7c7eadff3cbe0d9e15f50d36a7e4bfe4eec358588da3','2026-12-27T03:15:32.264Z');
INSERT INTO "route_record_slugs" VALUES ('event','d548a041-5178-475b-aeda-dadc374084c6','design-review-moved','design-review-moved');
INSERT INTO "route_record_slugs" VALUES ('event','0949f950-20ab-4cb3-b0a3-bb479ae84abe','offsite','offsite');
INSERT INTO "route_record_slugs" VALUES ('event','76ba27fd-4a0b-4133-9f56-60240daeb181','public-holiday','public-holiday');
INSERT INTO "route_record_slugs" VALUES ('event','8e528e5e-a2dd-4c8c-9801-402feeacc0af','call-abroad','call-abroad');
INSERT INTO "route_record_slugs" VALUES ('event','97bbbf20-37ff-49df-aebc-53d4385492de','offset-zone','offset-zone');
INSERT INTO "route_record_slugs" VALUES ('event','25bb86e3-6d26-439e-ba0b-4f820a722f51','workshop','workshop');
INSERT INTO "route_record_slugs" VALUES ('event','c5c3197e-37bc-481c-83ae-7b56f6bb4a7d','cleared-details','cleared-details');
INSERT INTO "route_record_slugs" VALUES ('event','a7f97427-3c6f-4e14-acbc-6a56423ddaa6','taken-back-out-of-the-trash','taken-back-out-of-the-trash');
INSERT INTO "route_slug_aliases" VALUES ('event','design-review','d548a041-5178-475b-aeda-dadc374084c6');
INSERT INTO "route_slug_aliases" VALUES ('event','holiday','76ba27fd-4a0b-4133-9f56-60240daeb181');
INSERT INTO "route_slug_aliases" VALUES ('event','in-the-trash','6314aac4-480d-483f-b80e-83b0792b441d');
INSERT INTO "route_slug_aliases" VALUES ('event','all-day-in-the-trash','533cc38c-8af7-4f09-a1a6-1d1f1be0c87a');
INSERT INTO "route_slug_aliases" VALUES ('event','taken-back-out-of-the-trash','a7f97427-3c6f-4e14-acbc-6a56423ddaa6');
INSERT INTO "route_slug_aliases" VALUES ('event','removed-for-good','5553028b-4a1c-428b-8016-e1b4833c6e0e');
INSERT INTO "route_slug_aliases" VALUES ('event','call-abroad','8e528e5e-a2dd-4c8c-9801-402feeacc0af');
INSERT INTO "route_slug_aliases" VALUES ('event','never-kept','8e528e5e-a2dd-4c8c-9801-402feeacc0af');
INSERT INTO "route_slug_sources" VALUES ('event');
CREATE UNIQUE INDEX trash_live_marker ON trash_items(collection, record_id) WHERE snapshot IS NULL;
CREATE INDEX trash_due ON trash_items(purge_at) WHERE purge_at IS NOT NULL;
CREATE UNIQUE INDEX route_record_slug ON route_record_slugs(family, slug);
CREATE INDEX route_slug_alias_owner ON route_slug_aliases(family, id);
CREATE TRIGGER "route_slug_event_insert" AFTER INSERT ON difm_calendar_events FOR EACH ROW BEGIN
      INSERT INTO route_slug_changes (family,id,title,deleted) SELECT 'event', CAST(row.id AS TEXT), row.title, 0 FROM difm_calendar_events AS row WHERE row.id = new.id AND (row.deleted = 0);
    END;
CREATE TRIGGER "route_slug_event_update" AFTER UPDATE ON difm_calendar_events FOR EACH ROW BEGIN
      INSERT INTO route_slug_changes (family,id,title,deleted) SELECT 'event', CAST(row.id AS TEXT), row.title, NOT (row.deleted = 0) FROM difm_calendar_events AS row WHERE row.id = new.id
        AND ((old.title) IS NOT (new.title)
          OR (old.deleted = 0) IS NOT (new.deleted = 0));
    END;
CREATE TRIGGER "route_slug_event_delete" AFTER DELETE ON difm_calendar_events FOR EACH ROW BEGIN
      INSERT INTO route_slug_changes (family,id,title,deleted) VALUES ('event', old.id, NULL, 1);
    END;
