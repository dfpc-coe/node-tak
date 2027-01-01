# CHANGELOG

## Emoji Cheatsheet
- :pencil2: doc updates
- :bug: when fixing a bug
- :rocket: when making general improvements
- :white_check_mark: when adding tests
- :arrow_up: when upgrading dependencies
- :tada: when adding new features

## Version History

### Pending

### v12.54.1 - 2026-12-31

- :bug: `Files.config` fell back to `/files/api/config` only when `/Marti/api/files/config` answered 404. TAK Server 5.8-RELEASE105 answers 400 there, so the call failed. It now falls back on any HTTP error - Issue 55

### v12.54.0 - 2026-12-29

- :bug: A character of more than one byte that was split across two socket reads was replaced by `\uFFFD` characters in the received CoT. The socket is now decoded with `StringDecoder`
- :rocket: Remove `lib/stream.ts` (`stream2buffer`) in favour of `node:stream/consumers`
- :bug: Multipart uploads are now serialized by `undici` and the internal multipart encoder is removed. The internal encoder wrote CR and LF in a field name or file name as is; they are now written as `%0D` and `%0A` - Credit @tonghuaroot - BTY-2026-12-29-Upload-File-Name-Line-Breaks-Not-Encoded
- :bug: `Files.uploadPackage` read a `Readable` body into memory in full and held about four copies of it. A `Readable` is now written to a private temporary file (directory `0700`, file `0600`, removed when the request ends) and sent from there, so memory use no longer grows with the size of the package - Credit @tonghuaroot - BTY-2026-12-29-Data-Package-Upload-To-TAK-Server-Held-In-Memory
- :tada: `Files.uploadPackage` accepts a `Blob`, such as one from `fs.openAsBlob()`, which is sent without a temporary file
- :rocket: A `FormData` body sent with password or token auth is streamed with chunked transfer encoding
- :bug: `Files.uploadPackage` with password or token auth sent the text `[object FormData]` in place of the file
- :rocket: `TAKAPI.fetch` accepts a `FormData` from `undici` or the Node.js built-in, and converts the built-in one

### v12.53.0 - 2026-12-29

- :bug: `CoTCache` was limited by entry count only and removed expired entries only when the next new event was parsed. It now retains at most `maxChars` characters of XML (default 64 MiB), parses an event longer than that without caching it, and removes expired entries on a timer, within two `ttl` of being parsed - Credit @tonghuaroot - BTY-2026-12-29-Shared-Message-Cache-Has-No-Size-Limit
- :tada: Add `maxChars` to `CoTCacheOptions` and a `chars` getter to `CoTCache`

### v12.52.0 - 2026-12-29

- :bug: `destroy()` keeps an `error` listener on the discarded socket so a late socket error, such as the peer closing before the TLS handshake completes, no longer throws an uncaught exception

### v12.51.0 - 2026-12-29

- :tada: `Credentials.generate()` accepts a `clientUid` to enroll the certificate with, which TAK Server compares against the UID of SA messages when `validateClientUid` is enabled. Defaults to `<username> (ETL)` as before

### v12.50.0 - 2026-12-28

- :bug: `Credentials.generate()` returned only `ca0` & `ca1` of the signing chain, so with a longer chain (Root, Intermediate & signing CA) the Root was missing. Every CA TAK Server returns is now kept
- :bug: `Credentials.generate()` wrote the new private key to a file in the temp directory, readable by other local users on most systems, while the Certificate Signing Request was built. The key & request are now created in memory and `pem` is no longer a runtime dependency. The key is returned as PKCS#8 (`BEGIN PRIVATE KEY`)
- :tada: `Credentials.p12()` builds a password protected P12 container and `Credentials.export()` writes the client certificate to disk as a P12 container or as PEM certificate & key files. Available in the CLI as `tak credential export --type <p12|pem>`

### v12.49.0 - 2026-12-27

- :bug: `Files.delete()` sent `DELETE /Marti/sync/delete`, which TAK Server answers with a 403. It now uses `DELETE /Marti/api/files/{hash}`
- :bug: `Files.config()` returned a 404 from TAK Server 5.9-RELEASE-39, which serves it at `/Marti/api/files/config`. That path is tried first, then the old `/files/api/config`

### v12.48.2 - 2026-12-25

- :bug: The CLI created `~/.tak.json`, which holds the client certificate & private key, with default permissions, readable by other local users on most systems. It is now created as `0600`, an existing file is tightened when it is loaded or saved, and the P12 Container Password prompt no longer echoes input - BTY-2026-12-25-node-tak-CLI-Profile-File-Readable-By-Other-Local-Users

### v12.48.1 - 2026-12-25

- :bug: The Certificate calls placed `hash` & `ids` into the request path as written, and the Mission, Mission Layer, Mission Property, Mission Invite, CITrap, ExCheck, Files, Query, Injector, Video & User Management calls encoded their identifiers but accepted `.` & `..`, which shorten the path by one segment. Every identifier placed in a path is now encoded as a single segment and `.`, `..` & empty values are refused - BTY-2026-12-25-Unencoded-Values-In-Request-Paths

### v12.48.0 - 2026-12-24

- :arrow_up: Update to 3X faster XML parser

### v12.47.0 - 2026-12-24

- :rocket: `write()` with `stripFlow` copies the CoT directly instead of through a JSON round trip. The copy is identical and the caller's CoT is still never modified
- :rocket: `APIAuthCertificate` reuses TAK Server connections instead of opening a new TLS connection for every request. Connections are shared by every instance with the same server, certificate & verification settings, idle ones close within 30 seconds, and `APIAuthCertificate.closeAll()` closes them on demand
- :bug: An incoming `<event>` that never closed was held in memory without limit, and each chunk received re-scanned everything held. A connection now holds at most `maxEventSize` characters (default 64 MiB) of an unclosed event, then emits `'error'` and closes, and only newly received data is scanned. Data outside an `<event>` is no longer retained - BTY-2026-06-06-node-tak-Receive-Buffer-Growth
- :tada: Add `maxEventSize` to `TAKOptions`

### v12.46.1 - 2026-12-24

- :bug: `Video.update()`, `Repeater.delete()` & `Files.adminDelete()` encode their ID in the request path
- :bug: `MissionLog` & `MissionLayer` reject an empty, `.` or `..` log ID or layer UID

### v12.46.0 - 2026-12-24

- :arrow_up: Update `@inquirer/prompts` to v10
- :tada: `APIAuthCertificate` accepts an optional `{ ca, rejectUnauthorized }` to verify the TAK Server certificate. Verification remains off by default, matching `TAK.connect()` - Credit @tonghuaroot & @beartester34 - BTY-2026-12-23-TAK-Server-Certificate-Not-Verified

### v12.45.0 - 2026-12-24

- :arrow_up: Build & document with TypeScript 7 alone, replacing `typedoc` with `typedoc-ts7`
- :bug: `Mission.list()` no longer sends `keywordFilter` & `groupFilter`, which no TAK Server endpoint reads. They are deprecated aliases of `keyword` & `group` and are rejected alongside `paged: true`, as the paged endpoint cannot filter by either
- :rocket: `Mission.list()` accepts the TAK Server 5.9 `limit`, `page`, `sort`, `ascending`, `nameFilter`, `keyword`, `group` & `allGroups` filters on the unpaged endpoint
- :tada: Add `Mission.count()` (`/Marti/api/missioncount`)
- :rocket: `Mission` gains `lastEdited` & `boundingPolygon`
- :rocket: `Files.list()` accepts `mission`, `keyword`, `tool`, `hash`, `uid`, `name`, `mimetype`, time, spatial & altitude filters and types `hash`, `creatorUid`, `tool`, `contentType`, `expiration`, `groups` & location on each result
- :rocket: `Package.list()` accepts `keywords` & `mimetype` filters
- :bug: `MissionLog.delete()` & `MissionLayer.rename()` encode the log ID & layer UID in the request path

### v12.44.0 - 2026-12-20

- :tada: Add `CITrap` API for searching, reading, filing, updating and deleting reports filed with the TAK Reports (CI-TRAP) plugin
- :tada: Add `ExCheck` API for checklist templates, running checklists, their tasks and Data Sync references

### v12.43.0 - 2026-12-11

- :rocket: Update `node-cot` and default to extensions being parsed

### v12.42.0 - 2026-12-10

- :arrow_up: Update core deps 

### v12.41.0 - 2026-12-09

- :rocket: Add `CoTCache` & the `cache` connection option so connections receiving the same events share a single parse

### v12.40.0 - 2026-12-08

- :bug: `Mission.create()` keeps the creator's `token` when `keywords` are given instead of dropping it with the keywords response
- :rocket: Errors thrown for TAK Server's JSON error envelope (`{ status, code, message }`) carry the inner `message` instead of the raw JSON document

### v12.39.1 - 2026-12-01

- :bug: `Video.create()` & `Video.update()` write feeds that survive TAK Server's legacy `/Marti/vcm` conversion used by ATAK & iTAK: the default port is made explicit (no more `-1`), the query string (ie: SRT `streamid`) is escaped into the path, and `networkTimeout`, `rtspReliable` & `ignoreEmbeddedKLV` are defaulted. `Video.list()` & `Video.get()` reverse the escaping

### v12.39.0 - 2026-11-30

- :tada: Add `Files.metadata()` for the File Manager list (`/Marti/api/files/metadata`) with `mission`, `missionFiles` (TAK Server 5.9), `missionPackage`, `name`, sort & paging filters
- :rocket: `Files.count()` accepts `mission` & `missionPackage` filters
- :bug: `Mission.children()` returns an empty list instead of throwing when TAK Server responds with a 404 for a mission without children
- :rocket: `Mission.parent()` returns `null` instead of throwing a 404 when the mission has no parent
- :rocket: `Mission.setParent()` returns `void` & rejects a mission being set as its own parent, which TAK Server would otherwise accept
- :bug: Log only the CoT that failed to parse instead of the entire socket chunk

### v12.38.0 - 2026-11-21

- :arrow_up: Migrate to OXLint from ESLint and fix surfaced errors

### v12.37.0 - 2026-11-16

- :bug: `MissionLayer` UID `details.location`, `details.callsign` & `creatorUid` are now optional - TAK Server omits `location` when a CoT has a zero lat or lon, as routes (`b-m-r`) do, which caused layer list responses containing a route to fail schema validation
- :rocket: Add `MissionUidDetails` & `MissionMapLayer` and type `MissionLayer` `contents` & `maplayers`, matching the TAK Server `UidDetails`, `Resource` & `MapLayer` models
- :rocket: `MissionContent` gains `filename`, `contentType`, `tool`, `latitude`, `longitude`, `altitude` & `groups`

### v12.36.3 - 2026-11-09

- :arrow_up: Update core deps

### v12.36.2 - 2026-11-09

- :bug: `Mission.create` trims the mission name before validation and submission - TAK Server trims names on creation, so the returned `Mission.name` now matches what the caller keeps

### v12.36.1 - 2026-11-04

- :bug: Fill in `Mission.defaultRole` as `MISSION_SUBSCRIBER` when TAK Server omits it, matching the role the server applies to new subscribers

### v12.36.0 - 2026-11-04

- :tada: Add `defaultRole` to the `Mission` schema & `MissionUpdateInput` so the default subscriber role of an existing mission can be read & changed
- :tada: Add `Mission.setPassword()` & `Mission.removePassword()`

### v12.35.0 - 2026-11-04

- :tada: Add `Mission.parent()` & `Mission.clearParent()` for reading and clearing a child mission's parent

### v12.34.0 - 2026-11-04

- :tada: Add `Mission.removeUser()` for removing another subscriber via a role-less `PUT .../role`; `SetRoleInput.username` & `role` are now optional

### v12.33.0 - 2026-10-27

- :rocket: Allow the Mission Archive API to accept a GUID in addition to a name, matching other Mission APIs

### v12.32.0 - 2026-10-26

- :tada: Add `Query.sa` & `Query.saFeats` for the TAK Server `/Marti/api/cot/sa` Situational Awareness query - every CoT visible to the caller within a time window given as `start`/`end` or `secago` (max 24 hours, validated client-side), optionally restricted to a bounding box
- :rocket: `Query.historyFeats` tolerates an empty / missing `<events>` body instead of throwing

### v12.31.1 - 2026-10-05

- :arrow_up: Update core deps

### v12.31.0 - 2026-09-29

- :tada: Add `MissionProperty` API module for TAK Server 5.9+ Mission key/value properties (`list` with optional `prefix`, `get`, `set` (upsert), `delete`, `deleteAll`)

### v12.30.0 - 2026-09-04

- :tada: Add `UserManagement` API module & `tak user-management` CLI command implementing the File User Account Management API (`createUser`, `createUsers`, `listUsers`, `userGroups`, `changePassword`, `updateUserGroups`, `updateGroupUsers`, `deleteUser`, `listGroups`, `groupUsers`)

### v12.29.0 - 2026-09-03

- :tada: `Files.upload()` accepts an optional `uid` to set the UID metadata of the uploaded file

### v12.28.0 - 2026-08-28

- :tada: `Mission.list()` now accepts `paged: true` to call `GET /Marti/api/pagedmissions` with `page`, `pagesize`, `sort`, `ascending`, `nameFilter` & `uidFilter` params

### v12.27.0 - 2026-08-28

- :rocket: `Mission.changes()` now calls `GET /Marti/api/missions/guid/{guid}/changes` directly (TAK Server >= 5.6) instead of resolving the GUID to a name first
- :rocket: `MissionLayer.list()` restored to `GET /Marti/api/missions/guid/{guid}/layers` now that https://issues.tak.gov/browse/TKS-1023 is resolved
- :rocket: `MissionLayer.get()` now calls `GET /Marti/api/missions[/guid]/{mission}/layers/{layerUid}` instead of listing all layers & filtering client side - this also returns nested layers, not just top level ones

### v12.26.1 - 2026-08-24

- :bug: `APIAuthCertificate.fetch()` now defaults the request method to `GET` - undici's `Client.request` requires one, so every call that omitted it (`Certificate.list*()`, `Certificate.get()`, `Certificate.probe()`, `MissionLog` list) failed with `UND_ERR_INVALID_ARG: method must be a string` under certificate auth

### v12.26.0 - 2026-08-24

- :tada: Add `Certificate.listActive()` (`GET /Marti/api/certadmin/cert/active`) & `Certificate.downloadIds()` (`GET /Marti/api/certadmin/cert/download/{ids}`, returns the ZIP archive as a `Readable`)
- :tada: Add `Certificate.validate(pem)` which evaluates expiry locally and looks up the TAK Server revocation record by SHA-256 fingerprint (the same `hash` consulted by `X509Authenticator`) via the user's certificate list, returning `expired`/`revoked`/`known`/`valid` along with the matching `certificate` record - `CertificateValidation` is exported. The record is fetched with `get(hash)` (a single cached row on the TAK Server) falling back to the user's certificate list when the server answers 500, which is how it reports an unknown hash
- :tada: Add `Certificate.probe()` which checks whether the TAK Server accepts the API's own credentials via `GET /Marti/api/version` - the cheapest authoritative check as the X509 filter runs (and rethrows) on every request. Returns `{ accepted, version }` or `{ accepted: false, reason: 'revoked' | 'rejected' | 'tls', message }`; non-authentication errors are rethrown. `CertificateProbe` is exported

### v12.25.0 - 2026-08-24

- :tada: TAK Server HTML error pages (Tomcat/Spring "Exception Report" documents) returned by the API are now parsed into a `TAKServerError` instead of the raw HTML being used as the error message - `message`/`safe` contain the human readable `Message` (falling back to `Description`, the Exception's message, the page `<title>` or the visible text) while `details` contains a plain-text breakdown (status line, labelled fields & exception trace) suitable for an "Advanced" UI section and `html` retains the unmodified page. Pages are parsed with the existing `@tak-ps/xml-js` dependency (Tomcat emits well-formed XHTML) with a visible-text fallback for malformed documents. `TAKServerError`, `parseHTMLError()`, `isHTML()`, `summarizeHTMLError()` & `formatHTMLError()` are exported
- :bug: Errors thrown within `TAKAPI.fetch` are now rethrown when they are any `Err` subclass (previously matched on `name === 'PublicError'` only)

### v12.24.0 - 2026-08-11

- :tada: `Mission.latestFeats()` & `MissionLayer.latestFeats()` now parse each CoT in the TAK Server response individually via `CoTParser.from_xml_document()` and return `{ features, invalid }` - unparseable CoTs are collected in `invalid` as `{ error, feature }` (the raw unmutated xml-js event) so a single poisoned CoT no longer prevents the valid Data Sync features from being returned (previously the entire call would throw)
- :arrow_up: `@tak-ps/node-cot` peerDependency is now `^14.52.0` as `CoTParser.from_xml_document()` is required
- :tada: `Credentials.generate()` now supports `APIAuthToken` (OIDC/OAuth Bearer) authentication for Certificate Enrollment - the caller must supply `opts.username` as TAK Server requires the CSR CN to match the username derived from the token claims
- :rocket: `Credentials.generate()` accepts an optional `opts.username` override for the Certificate CN under Password auth

### v12.23.1 - 2026-07-27

- :bug: `MissionLayer.name` is now optional - `ITEM` layers represent filed Mission content and are returned by the TAK Server without a name, failing schema validation

### v12.23.0 - 2026-07-15

- :tada: Add `MissionLayer.attachUids()` to file Mission CoT UIDs under a Mission Layer (moving them from any current layer)
- :tada: Add `MissionLayer.setParent()` to re-parent Mission Layers, including moving `ITEM` layers back to the Mission root

### v12.22.0 - 2026-07-14

- :rocket: Version Sync

### v12.21.0 - 2026-07-14

- :bug: Fix `Mission.setRole()` to send `role` as a bare enum query param (matching TAK Server) and stop reading a non-existent JSON body from the response
- :white_check_mark: Add test coverage for `Mission.setRole`, `Mission.subscriptionRoles`, and `Mission.unsubscribe`

### v12.20.1 - 2025-07-13

- :arrow_up: Update Core Deps

### v12.20.0 - 2025-07-07

- :rocket: Return an error if a File.download results in an upstream 404
- :arrow_up: Update Core Deps

### v12.19.0 - 2025-07-01

- :arrow_up: Migrate to `@tak-ps/xml-js` which is a fill TypeScript port of `xml-js`
- :bug: Fix attribute escaping in `xml-js` to ensure callsigns with `&` are properly escaped

### v12.18.3 - 2026-06-24

- :arrow_up: Update Core Deps

### v12.18.2 - 2026-06-23

- :bug: Fix issue with undefined handling in Mission Update

### v12.18.1 - 2026-06-22

- :bug: Check for undefined keywords instead of empty array

### v12.18.0 - 2026-06-12

- :arrow_up: Update Core Deps

### v12.17.0 - 2026-05-21

- :rocket: Add support for entryUID and ContentHashes in Mission Logs

### v12.16.0 - 2026-05-03

- :arrow_up: Update Core Deps

### v12.15.3 - 2026-05-03

- :arrow_up: Update Core Deps

### v12.15.2 - 2026-04-27

- :bug: MimeType fallback on File upload

### v12.15.1 - 2026-04-24

- :bug: Use provided headers in Mission Update

### v12.15.0 - 2026-04-24

- :rocket: Add support for changing groups on Missions

### v12.14.0 - 2026-04-23

- :rocket: Add support for setting keywords and deleting keywords on Missions

### v12.13.0 - 2026-04-22

- :rocket: Surface cause of a failed network request in error message

### v12.12.0 - 2026-04-21

- :tada: Add Mission Children/Parent API

### v12.11.1 - 2026-04-20

- :bug: Fix URL endpoints

### v12.11.0 - 2026-04-20

- :tada: Handle Mission Package Updates

### v12.10.0 - 2026-04-14

- :rocket: handle multipart form data internally

### v12.9.0 - 2026-04-13

- :arrow_up: Remove `tape` in favor of `node:test` and update tests accordingly

### v12.8.0 - 2026-04-13

- :arrow_up: Remove use of `form-data`

### v12.7.0 - 2026-04-13

- :arrow_up: Migrate to Typescript 6.0

### v12.6.0 - 2026-04-08

- :arrow_up: Migrate to DFPC controlled P12 extractor library

### v12.5.0 - 2026-04-06

- :arrow_up: Update to TypeScript@6

### v12.4.0 - 2026-03-18

- :arrow_up: Update pinned node-cot dep

### v12.3.1 - 2026-03-18

- :arrow_up: Update pinned node-cot dep

### v12.3.0 - 2026-03-18

- :rocket: Enable Flow Stripping Option

### v12.2.1 - 2026-03-13

- :rocket: Switch to using body to avoid URL encoding issues

### v12.2.0 - 2026-03-06

- :rocket: Adjust mission contentResource to support REMOVE_CONTENT

### v12.1.0 - 2026-03-02

- :bug: Fix connect_ssl race condition where a stale socket's delayed close or end event could destroy a newly-reconnected socket, leaving the connection permanently dead after a server restart.

### v12.0.0 - 2026-02-11

- :tada: Significantly improve memory performance of client when writing large amounts of data

### v11.26.2 - 2026-02-05

- :bug: Wrap return type of Client list in TAKList object

### v11.26.1 - 2026-02-05

- :rocket: Allow specifying Client Endpoint List query parameters

### v11.26.0 - 2026-02-05

- :tada: Add support for Client Endpoint List

### v11.25.2 - 2026-02-03

- :arrow_up: Update Core Deps

### v11.25.1 - 2026-01-28

- :rocket: MissionGuid is optional

### v11.25.0 - 2026-01-28

- :rocket: Update MissionChange type

### v11.24.0 - 2026-01-06

- :rocket: Require clientUid in Mission Invite List

### v11.23.0 - 2026-01-05

- :rocket: Updated Mission Invite after talking to TPC Developers

### v11.22.0 - 2026-01-05

- :rocket: Add Mission Invite Get and improve List Support

### v11.21.0 - 2026-01-05

- :tada: Add Mission Invite & Uninvite Support

### v11.20.2 - 2025-12-24

- :bug: Update Github Actions Workflow

### v11.20.1 - 2025-12-21

- :bug: Update Github Actions Workflow

### v11.20.0 - 2025-12-21

- :tada: Introduce deleting/revoking by ID and add TS Docs

### v11.19.0 - 2025-12-21

- :tada: Introduce first batch of Certificate APIs

### v11.18.2 - 2025-12-16

- :rocket: Add Build Step

### v11.18.1 - 2025-12-15

- :rocket: Update Release Process

### v11.18.0 - 2025-12-04

- :rocket: Update Mission type to require description

### v11.17.4 - 2025-12-03

- :bug: Update Mission must occur via `guid`

### v11.17.3 - 2025-12-02

- :bug: Fix Mission Creation with Groups

### v11.17.2 - 2025-12-02

- :rocket: Use `PUT` For Mission Creation

### v11.17.1 - 2025-12-02

- :rocket: Fix Group Assignments in Mission Updates

### v11.17.0 - 2025-12-02

- :tada: Allow setting keywords when creating or updating Missions

### v11.16.0 - 2025-12-02

- :tada: Mission Updates

### v11.15.0 - 2025-11-30

- :tada: Introduce Listing Mission Invites

### v11.14.0 - 2025-11-19

- :rocket: Allow filtering Data Packages by name

### v11.13.0 - 2025-11-10

- :rocket: Add Iconset API Wrapper

### v11.12.0 - 2025-10-29

- :bug: Due to a bug in TAK Server (https://issues.tak.gov/browse/TKS-1023) patch the Mission List Layers to only use Mission Name

### v11.11.0 - 2025-10-29

- :rocket: Add interactive subcommand selection

### v11.10.1 - 2025-10-24

- :rocket: Additional `dtg` Log support

### v11.10.0 - 2025-10-24

- :rocket: Allow setting Log `dtg` values

### v11.9.8 - 2025-10-09

- :bug: Throw invalid password for 401 or 403 code on OAuth Generation

### v11.9.7 - 2025-10-09

- :bug: Make `Package.MIMEType` optional

### v11.9.6 - 2025-10-09

- :bug: Make `Mission.Content[].SubmissionUser` optional
- :bug: Make `Mission.Content[].MimeType` optional

### v11.9.5 - 2025-10-09

- :bug: Make `Package.SubmissionUser` optional

### v11.9.4 - 2025-10-09

- :bug: Make `Package.Keywords` optional

### v11.9.3 - 2025-10-09

- :bug: Make `Package.Tool` optional

### v11.9.2 - 2025-10-07

- :bug: Pass LogID value in Mission Log Update

### v11.9.1 - 2025-09-29

- :rocket: Don't allow forward slashes in Mission Names

### v11.9.0 - 2025-09-29

- :rocket: Mission Creation is now done by a single query param

### v11.8.0 - 2025-09-11

- :rocket: Include Int Certs in returned CA chain

### v11.7.0 - 2025-09-11

- :tada: Add `Security` Module

### v11.6.0 - 2025-09-07

- :tada: Allow setting Groups when creating a Mission Package
- :rocket: Add the ability to set keywords on a Mission Package

### v11.5.0 - 2025-09-07

- :rocket: Migrate to `xml-js` and remove `xml2js` to reduce dependency count

### v11.4.0 - 2025-09-07

- :tada: Allow constructor opts to pass through CoT Parser options

### v11.3.1

- :bug: Remove Debug Calls
- :arrow_up: Update Core Deps

### v11.3.0

- :tada: Add support for Group Selection in Video Creation API (v2)

### v11.2.2

- :bug: Make CreatorUID Optional

### v11.2.1

- :bug: Make CreatorUID Optional

### v11.2.0

- :rocket: Explicitly export Type Definitions in package.json
- :rocket: Include declaration files in build process

### v11.1.1

- :rocket: Handle different content-types in Package List API

### v11.1.0

- :rocket: TAK Server 5.5 changed the Cookie format so this PR switches to Bearer tokens

### v11.0.1

- :arrow_up: Update Core Deps

### v11.0.0

- :rocket: Update `TAK.write` function to use promises
- :rocket: Update all instances of CoTParser to await new Promise

### v10.2.0

- :arrow_up: Update Mission Response expectations

### v10.1.0

- :arrow_up: Include CA list in SignClient list

### v10.0.0

- :arrow_up: Migrate to `node-cot@13`

### v9.3.2

- :arrow_up: Update Core Deps

### v9.3.1

- :arrow_up: Update Core Deps

### v9.3.0

- :tada: Add Profile Connection API Call

### v9.2.2

- :arrow_up: Update Core Deps

### v9.2.1

- :bug: Ensure MissionTokens are used internally if present in a top level call

### v9.2.0

- :rocket: Ensure Mission Name meets regex/length requirements of TAK Server on creation
- :tada: Add Locate API SDK

### v9.1.0

- :rocket: Register and validate `--format` flag in CLI
- :tada: Allow specifying custom p12 file for auth

### v9.0.1

- :bug: Fix Global bin registration

### v9.0.0

- :rocket: *Breaking* Change TAK constructor & connect sig. to make CloudTAK used props optional
- :tada: Introduce new CLI
- :tada: Introduce `Files.list` API Integration

### v8.10.0

- :rocket: Support additional TLS options

### v8.9.0

- :rocket: Allow getting & setting repeater period

### v8.8.1

- :bug: Fix relative path

### v8.8.0

- :rocket: Add exports field to package.json

### v8.7.0

- :tada: Add ability to delete Repeater

### v8.6.0

- :tada: Add initial support for the Repeaters API

### v8.5.0

- :tada: Add initial support for the Injectors API

### v8.4.1

- :bug: Fix named export

### v8.4.0

- :tada: Include TAK API Operations SDK

### v8.3.0

- :rocket: Events are always forwarded regardless of destroyed status
- :arrow_up: Update all core deps

### v8.2.1

- :rocket: Explicit TS return defs

### v8.2.0

- :arrow_up: Update all core deps

### v8.1.0

- :arrow_up: Update all core deps

### v8.0.0

- :arrow_up: Update required `node-cot` version to 12

### v7.0.0

- :arrow_up: Update required `node-cot` version to 11

### v6.0.0

- :arrow_up: Update required `node-cot` version to 10

### v5.0.0

- :arrow_up: Update required `node-cot` version to 9

### v4.4.0

- :rocket: Remove Remainder

### v4.3.1

- :bug: Optimize Regex Compilation

### v4.3.0

- :bug: Optimize Regex Compilation

### v4.2.0

- :bug: Fix remainder values for multi-line regex

### v4.1.1

- :bug: Fix lints

### v4.1.0

- :rocket: Support parsing XML CoTs with multiline fields

### v4.0.2

- :arrow_up: Add necessary library types

### v4.0.1

- :arrow_up: Update required `node-tak` version to 8.0.1

### v4.0.0

- :arrow_up: Update required `node-tak` version to 8

### v3.0.0

- :arrow_up: Update required `node-tak` version to 7

### v2.1.2

- :rocket: Add automatic GH Release

### v2.1.1

- :arrow_up: Move ts-eslint to dev deps

### v2.1.0

- :arrow_up: Update to ESLint Flat Config System

### v2.0.1

- :white_check_mark: Fix tests

### v2.0.0

- :arrow_up: Update `node-cot@6.1` Which uses the new `.properties.metadata` for user defined properties

### v1.9.0

- :arrow_up: Increase Ping Aggressiveness

### v1.8.0

- :arrow_up: Update to latest TS Libraries and Node-COT@5.5

### v1.7.0

- :bug: Fix leak where retries would spin up new Ping Intervals

### v1.6.1

- :bug: Fix capture group to not be numbered

### v1.6.0

- :bug: Update regex in findCoT to find `<event>` but not `<events>`
- :arrow_up: Update to latest deps

### v1.5.0

- :arrow_up: Update to latest deps
- :rocket: Add `secureConnect` event

### v1.4.0

- :bug: Destory client when a new client is created after `reconnect` is called

### v1.3.0

- :rocket: Perform initial parsing in try/catch
- :rocket: Remove ts-ignores now that node-cot has strong type defs

### v1.2.0

- :arrow_up: Move `node-cot` to `peerDependencies`

### v1.0.2

- :arrow_up: Update node-cot

### v1.0.1

- :arrow_up: Update node-cot

### v1.0.0

- :arrow_up: Update node-cot

### v0.4.2

- :arrow_up: Update node-cot

### v0.4.1

- :arrow_up: Update node-cot

### v0.4.0

- :rocket: Update node-cot to support encoding Polygons and LineStrings

### v0.3.3

- :bug: Non-Zero Opacity Level

### v0.3.2

- :bug: Close Polygons in Node-CoT

### v0.3.1

- :bug: Bump Build

### v0.3.0

- :bug: Properly encode Polygons in Node-COT

### v0.2.0

- :bug: Fix Lint Errors

### v0.1.0

- :pencil2: Add a CHANGELOG, Initial Commit
