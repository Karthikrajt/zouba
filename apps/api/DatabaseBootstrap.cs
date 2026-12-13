using Microsoft.EntityFrameworkCore;
using Npgsql;
namespace Zouba;

/// <summary>Creates/upgrades the application's schema before accepting requests.</summary>
public static class DatabaseBootstrap
{
    public static string RuntimeConnection(IConfiguration configuration)
    {
        var connection = configuration.GetConnectionString("DefaultConnection");
        if (string.IsNullOrWhiteSpace(connection)) connection = configuration.GetConnectionString("Store");
        if (string.IsNullOrWhiteSpace(connection))
            throw new InvalidOperationException("Set ConnectionStrings__DefaultConnection in private server configuration.");
        // Parse without logging, rewriting TLS, or persisting the supplied password.
        _ = new NpgsqlConnectionStringBuilder(connection);
        return connection;
    }

    public static string MigrationConnection(IConfiguration configuration)
    {
        var explicitConnection = configuration.GetConnectionString("Migrations");
        var connection = new NpgsqlConnectionStringBuilder(
            string.IsNullOrWhiteSpace(explicitConnection) ? RuntimeConnection(configuration) : explicitConnection);
        // Neon migrations need a direct connection, not its transaction-pooling endpoint.
        // Limit normalization to Neon's known -pooler hostname format; other providers are unchanged.
        if (string.IsNullOrWhiteSpace(explicitConnection) &&
            connection.Host.EndsWith(".neon.tech", StringComparison.OrdinalIgnoreCase) &&
            connection.Host.Contains("-pooler.", StringComparison.OrdinalIgnoreCase))
            connection.Host = connection.Host.Replace("-pooler.", ".", StringComparison.OrdinalIgnoreCase);
        if (connection.Host.EndsWith(".neon.tech", StringComparison.OrdinalIgnoreCase) &&
            connection.Host.Contains("-pooler.", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Use Neon's direct connection in ConnectionStrings__Migrations for schema initialization.");
        connection.Pooling = false;
        connection.Multiplexing = false;
        return connection.ConnectionString;
    }

    public static async Task InitializeAsync(WebApplication app, bool force = false)
    {
        if (!force && !app.Configuration.GetValue("Database:AutoMigrate", true)) return;
        var logger = app.Services.GetRequiredService<ILoggerFactory>().CreateLogger("DatabaseBootstrap");
        // An externally opened direct connection keeps the advisory lock and migrations on
        // the same PostgreSQL session. Never hold a session lock through transaction pooling.
        await using var connection = new NpgsqlConnection(MigrationConnection(app.Configuration));
        var locked = false;
        try
        {
            await connection.OpenAsync();
            await using (var gate = connection.CreateCommand())
            {
                gate.CommandText = "SELECT pg_try_advisory_lock(726667001::bigint)";
                locked = (bool)(await gate.ExecuteScalarAsync() ?? false);
            }
            if (!locked)
                throw new InvalidOperationException("Another instance is initializing the database. Retry startup after it finishes.");
            var options = new DbContextOptionsBuilder<StoreDb>().UseNpgsql(connection).Options;
            await using var db = new StoreDb(options);
            var pending = (await db.Database.GetPendingMigrationsAsync()).Count();
            await db.Database.MigrateAsync();
            // The store must work without importing demonstration products. This creates
            // just the initial settings row with all ordering/payment switches left off.
            if (!await db.Settings.AnyAsync())
            {
                db.Settings.Add(new StoreSetting());
                await db.SaveChangesAsync();
            }
            logger.LogInformation("Database initialized; {AppliedCount} pending migration(s) applied.", pending);
        }
        catch (Exception exception)
        {
            logger.LogError("Database initialization failed ({FailureType}); startup stopped. No reset was attempted.", exception.GetType().Name);
            throw new InvalidOperationException("Database setup did not complete. Check the private connection settings, TLS, schema permissions, existing schema and other starting instances. The API will not start with an uninitialized schema.");
        }
        finally
        {
            if (locked && connection.State == System.Data.ConnectionState.Open)
            {
                try
                {
                    await using var release = connection.CreateCommand();
                    release.CommandText = "SELECT pg_advisory_unlock(726667001::bigint)";
                    await release.ExecuteScalarAsync();
                }
                catch { /* Disposing the unpooled direct connection also releases its session lock. */ }
            }
        }
    }
}
