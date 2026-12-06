# MongoDB Replica Set (`rs0`) Setup, Rollback Safety & Concurrency Architecture Runbook

## 1. Local Windows Service Inspection Baseline
Verified on this machine (`2026-12-04`):
- **Windows Service:** `MongoDB` (`StartMode: Auto`)
- **Executable:** `C:\Program Files\MongoDB\Server\8.2\bin\mongod.exe`
- **Configuration File:** `C:\Program Files\MongoDB\Server\8.2\bin\mongod.cfg`
- **Existing Data Directory:** `C:\Program Files\MongoDB\Server\8.2\data` (WiredTiger standalone database `wanderwise_dev`, 33 collections)
- **Database Tools Installed:** `C:\Program Files\MongoDB\Tools\100\bin\mongodump.exe`, `mongorestore.exe`, `bsondump.exe`, plus `mongosh.exe`
- **Access Control Note:** Modifying `C:\Program Files\MongoDB\Server\8.2\bin\mongod.cfg` and stopping/restarting the `MongoDB` Windows service requires an elevated **Administrator** PowerShell prompt (`BUILTIN\Administrators` FullControl; standard users have `ReadAndExecute` only).

---

## 2. Pre-Change Backup & Verification (Non-Destructive)

Before altering `mongod.cfg` or enabling replication:

1. **Preserve the Existing Data Directory:** Never delete, recreate, or move `C:\Program Files\MongoDB\Server\8.2\data`.
2. **Back Up `mongod.cfg`:**
   ```powershell
   $bakDir = "C:\Users\Yeswanth_Agathamudi\AppData\Local\WanderwiseBackups\pre_rs0_$(Get-Date -Format yyyyMMdd)"
   New-Item -ItemType Directory -Force -Path $bakDir | Out-Null
   Copy-Item "C:\Program Files\MongoDB\Server\8.2\bin\mongod.cfg" "$bakDir\mongod.cfg.bak" -Force
   Get-FileHash "$bakDir\mongod.cfg.bak" -Algorithm SHA256
   ```
3. **Export Full Database Backup via `mongodump` & Verify with `bsondump`:**
   ```powershell
   & "C:\Program Files\MongoDB\Tools\100\bin\mongodump.exe" `
     --uri="mongodb://127.0.0.1:27017/wanderwise_dev" `
     --out="$bakDir\dump"
   & "C:\Program Files\MongoDB\Tools\100\bin\bsondump.exe" --quiet "$bakDir\dump\wanderwise_dev\destinations.bson" | Measure-Object -Line
   ```
   Confirm BSON record counts match live `db.getCollection(c).countDocuments({})` totals.

---

## 3. Enabling Single-Node Replica Set `rs0` (Run as Administrator)

1. Stop the Windows service gracefully (flushes WiredTiger checkpoints cleanly):
   ```powershell
   Stop-Service MongoDB
   ```
2. Update `C:\Program Files\MongoDB\Server\8.2\bin\mongod.cfg` so `#replication:` becomes:
   ```yaml
   replication:
     replSetName: "rs0"
   ```
   *(Leave `storage.dbPath: C:\Program Files\MongoDB\Server\8.2\data` and `net.port: 27017` / `bindIp: 127.0.0.1` unchanged.)*
3. Start the service:
   ```powershell
   Start-Service MongoDB
   ```
4. Initialize `rs0` **idempotently** inside `mongosh mongodb://127.0.0.1:27017`:
   ```javascript
   try {
     const status = rs.status();
     print("Replica set already initialized:", status.set);
   } catch (err) {
     if (err.codeName === "NotYetInitialized" || err.code === 94) {
       rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "127.0.0.1:27017" }] });
     } else {
       throw err;
     }
   }
   ```
5. Verify `PRIMARY` state & topology without altering data:
   ```javascript
   rs.status().members.map(m => ({ name: m.name, stateStr: m.stateStr, health: m.health }));
   db.adminCommand({ hello: 1 }); // setName: "rs0", isWritablePrimary: true
   ```
6. Update backend runtime configuration:
   - **Local:** `MONGODB_URI=mongodb://127.0.0.1:27017/wanderwise_dev?replicaSet=rs0` and `MONGO_REQUIRE_TRANSACTIONS=true`
   - **MongoDB Atlas:** `mongodb+srv://<cluster>.mongodb.net/<db>?retryWrites=true&w=majority` operates as a multi-node replica set natively (`hello.setName` populated automatically).

---

## 4. Effect of Replica-Set Metadata on Rollback to Standalone Mode & Tested Recovery Strategy

When `rs.initiate()` runs for the first time against an existing standalone `dbPath`:
1. MongoDB creates replica-set state collections inside the **`local`** system database (`local.system.replset`, `local.oplog.rs`, `local.replset.minvalid`) and switches WiredTiger transaction timestamps accordingly.
2. **Simply restoring the old `mongod.cfg` does NOT give a clean pre-replication state:**
   - Commenting out `replication:` and restarting `MongoDB` WILL boot `mongod` in standalone mode and allow reading `wanderwise_dev`, **but** the old `local.system.replset` and `local.oplog.rs` collections remain in `C:\Program Files\MongoDB\Server\8.2\data`.
   - **Operational hazards if you later re-enable replication or change `replSetName`/host:** Re-starting with replication enabled reads the stale `local.system.replset` document and can fail startup with `InvalidReplicaSetConfig` (host/setName mismatch), or experience oplog divergence between standalone writes and pre-rollback oplog entries!
3. **Tested Safe Recovery Strategy (Zero Unauthorized Data-Directory Deletion):**
   - **Option A — Re-attaching as Standalone for Read-Only Inspection / Emergency Access:**
     1. `Stop-Service MongoDB`, restore `mongod.cfg.bak` over `mongod.cfg`, `Start-Service MongoDB`.
     2. Set `MONGO_REQUIRE_TRANSACTIONS=false` in development `.env` (legacy read/write endpoints run while `runRequiredTransaction` safely blocks hotel transactions with HTTP `503 TRANSACTION_SUPPORT_REQUIRED`).
     3. Verify `wanderwise_dev` collection counts against the pre-change `mongodump` manifest.
   - **Option B — Clean Standalone Rebuild Using Verified Logical Backup (Requires Explicit Authorization):**
     - If you intentionally want a permanently de-replicated standalone server free of dormant `local.system.replset` / `local.oplog.rs` state, verify the `mongodump` backup with `bsondump`, provision a fresh clean data directory or approved restore target while keeping the old `data` directory renamed/preserved offline until verified, restore via `mongorestore`, and verify every collection count before retiring the old directory. Never run `db.dropDatabase()` or delete `C:\Program Files\MongoDB\Server\8.2\data` unprompted.

---

## 5. Inventory Concurrency Model: Gate A vs Phase 1B

| Operation | Phase | Concurrency Mechanism | Why |
| --- | --- | --- | --- |
| **Seller Property / Room / Inventory Edits** | Phase 1A (Models/Admin/Seller) | **Optimistic Concurrency (`__v` + `expectedVersion`)** -> Mongoose `VersionError` / explicit check mapped globally to HTTP **`409 CONCURRENT_MODIFICATION`**. | Protects concurrent seller vs admin updates on `HotelProperty`, `RoomType`, and seller rate/allotment edits from silently overwriting each other. |
| **Customer Multi-Night Hotel Booking** | **Phase 1B** *(Future Booking Engine)* | **Atomic Conditional Inventory Updates inside `runRequiredTransaction` (`rs0`)** (`$inc: { reservedCount: rooms }` guarded by `stopSell: false` and `$expr: { $lte: [{ $add: ['$reservedCount', rooms] }, '$totalAllotment'] }` across all nights in one ACID session). | **Optimistic concurrency alone (`__v`) is NOT sufficient to prevent overselling** across multiple nights and high-contention simultaneous checkouts: optimistic `__v` fails callers blindly after contention without multi-night atomic allotment locks and atomic rollback alongside `HotelBooking` creation. |
