# Database

Production uses PostgreSQL via EF Core, with the checked-in InitialStore migration and initial model snapshot. Run `dotnet run -- --migrate` from apps/api after setting ConnectionStrings__Store. The schema.sql is a human-readable equivalent; do not apply it separately to an EF-managed database.

Seed demonstration data with `dotnet run -- --seed`; it is explicit and never runs during normal startup. The defaults refuse orders. Create admin through the environment-driven setup command. No default password exists.

For future schema changes use `dotnet ef migrations add MeaningfulName`, inspect the generated SQL/snapshot, and validate upgrade/rollback against a disposable PostgreSQL database. Install dotnet-ef matching the EF Core 8 major version. The initial migration and snapshot could not be executed in this environment and require validation before use.

Back up with pg_dump using a private connection environment (never a password in logs), encrypt backups, and periodically restore into an isolated database. SQLite fallback files must not be migrated by copying them into production; import verified product data through reviewed tooling instead.

The AdminPayments migration (002-admin-payments.sql for human reference) adds protected gateway configuration, encrypted credential snapshots, payment event deduplication, configuration audit, order payment-mode fields and admin-editable content. Apply with the same --migrate command. Both migrations remain unverified on PostgreSQL in this environment.

Automatic startup initialization is now implemented in DatabaseBootstrap.cs. Configure ConnectionStrings__DefaultConnection and Database__AutoMigrate=true (default). Runtime retains a Neon pooled endpoint while initialization uses a direct connection and a session advisory lock. See docs/DATABASE-SETUP.md. No live Neon connection or migrations have been executed here.
