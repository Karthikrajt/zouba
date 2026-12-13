# DefaultConnection and automatic table setup

## Private connection configuration

Use the exact .NET configuration name `ConnectionStrings:DefaultConnection`, or `ConnectionStrings__DefaultConnection` in your server environment. The API also accepts the earlier `ConnectionStrings:Store` as a fallback. If using a private appsettings file outside source control, the shape is:

```json
{
  "ConnectionStrings": {
    "DefaultConnection": "Host=YOUR_NEON_POOLER_HOST;Database=neondb;Username=YOUR_USER;Password=YOUR_ROTATED_PASSWORD;SSL Mode=VerifyFull;Channel Binding=Require;"
  },
  "Database": { "AutoMigrate": true }
}
```

This is a redacted example; no supplied password is included. Environment variables override appsettings. The project does not automatically load `.env`. Do not put database credentials in VITE_ variables, React, browser storage, public admin settings, committed source or shared downloads. The database must be reachable before admin login can work, so its connection belongs to server deployment configuration.

The supplied password was shared in chat. Rotate it in Neon and use the replacement privately. Preserve certificate verification and channel binding. Supply any required CA trust through the host's trusted certificate store; do not disable TLS checks to make a connection work.

## Automatic initialization

`Database:AutoMigrate` defaults to true in this project. Before the API serves requests, it:

1. Opens the migration connection to the existing database. It does not provision a Neon account/project/database.
2. Acquires a PostgreSQL advisory lock on a dedicated, unpooled **direct** session. A second initializer fails startup safely rather than running migrations concurrently.
3. Applies the checked-in EF Core migrations, using the migration history to skip versions already applied.
4. Inserts the one initial Settings row if missing. It does not overwrite saved settings, create a default administrator or import demonstration products.
5. Releases the lock and starts serving requests. A failed connection/migration stops startup with a generic error and no database reset attempt.

The existing migrations create Products, Customers, Orders, OrderItems, Payments, Settings, GatewayConfigurations, GatewayAttempts, GatewayEvents and GatewayAudits, plus EF migration history and indexes. Category, inventory, addresses and gallery paths use the denormalized structures described in ARCHITECTURE.md; no extra dedicated tables are implied.

Migrations update schema only as specified in checked-in Up methods. They are not a generic repair tool for an unrelated existing schema. If tables already exist without matching EF history, initialization fails instead of dropping/recreating or silently adopting unknown tables. No EnsureDeleted, EnsureCreated, reset or rollback command runs on normal startup.

## Neon pooler versus direct connection

The supplied connection uses Neon's `-pooler` hostname. Runtime requests retain that pooled endpoint. Neon recommends direct connections for migrations. You can set `ConnectionStrings__Migrations` using the direct connection copied from Neon Console. If omitted, this application recognizes only the standard `…-pooler.…neon.tech` format and derives the direct hostname by removing that pooler suffix. The user/password/database/TLS options remain unchanged. Other PostgreSQL providers are not rewritten.

An explicitly supplied Neon pooler connection for migrations is rejected, since a session advisory lock must not be used across PgBouncer transaction pooling. Verify the derived/direct hostname in the Neon console when deploying. The direct migration role needs permission to create/alter the application schema. The normal runtime role can have fewer permissions.

For multi-instance production deployments, prefer an automated one-off schema initialization step with migration credentials:

```sh
# Private database environment must already be configured.
dotnet run --project apps/api -- --migrate
```

Then set `Database__AutoMigrate=false` for application replicas and use restricted runtime credentials. Normal API startup with AutoMigrate=true remains convenient for a single instance. No purchased hosting or deployment is configured by this change.

## Testing boundary

The startup implementation and migrations have not been compiled or executed against Neon in this environment. The provided database has not been inspected or modified. .NET build/process restrictions still prevent production-backend verification. The local preview continues to use SQLite and does not silently switch to Neon. Validate startup on a supported .NET/PostgreSQL machine using the rotated connection string.
