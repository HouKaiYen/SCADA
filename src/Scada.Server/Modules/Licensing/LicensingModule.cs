using System.Text.Json;
using Scada.Server.Modules.Accounts;

namespace Scada.Server.Modules.Licensing;

internal static class LicensingModule
{
    public static void AddLicensing(this IServiceCollection services)
    {
        services.AddSingleton<IHostIdentity, HostIdentity>();
        services.AddSingleton<OfflineLicense>();
        services.AddScoped<PostgresLicenseStore>();
    }

    public static void MapLicensing(this WebApplication app)
    {
        RouteGroupBuilder routes = app.MapGroup("/api/licensing")
            .RequireAuthorization(policy => policy.RequireRole(AccountsModule.Administrator));

        routes.MapGet("/request", (IHostIdentity hostIdentity) => Results.File(
            JsonSerializer.SerializeToUtf8Bytes(new { version = 1, hostId = hostIdentity.GetHostId() }),
            "application/json", "scada-license-request.json"));
        routes.MapGet("/status", async (OfflineLicense validator, PostgresLicenseStore store, CancellationToken cancellationToken) =>
        {
            OfflineLicense.Document? document = await store.ReadAsync(cancellationToken);
            OfflineLicense.Grant? grant = document is null ? null : validator.Verify(document);
            return grant is null ? Results.Ok(new { active = false }) : Results.Ok(grant);
        });
        routes.MapPost("/import", async (OfflineLicense.Document document, OfflineLicense validator,
            PostgresLicenseStore store, CancellationToken cancellationToken) =>
        {
            if (!validator.IsConfigured)
            {
                return Results.Problem("The SCADA license verification key is not configured.", statusCode: 503);
            }

            OfflineLicense.Grant? grant = validator.Verify(document);
            if (grant is null)
            {
                return Results.BadRequest(new { error = "Invalid license signature, contents, or host." });
            }

            await store.SaveAsync(document, cancellationToken);
            return Results.Ok(grant);
        });
    }
}
