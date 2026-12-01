using System.Net;
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;

namespace Scada.Server.Modules.Accounts;

internal static class AccountsEndpoints
{
    public static void MapAccounts(this WebApplication app)
    {
        RouteGroupBuilder routes = app.MapGroup("/api/auth");
        routes.MapPost("/login", LoginAsync).RequireRateLimiting(AccountsModule.CredentialRequests);
        routes.MapPost("/initial-password", ChangeInitialPasswordAsync).RequireRateLimiting(AccountsModule.CredentialRequests);
        routes.MapPost("/logout", async (HttpContext context) =>
        {
            await context.SignOutAsync();
            return Results.NoContent();
        }).RequireAuthorization();
        routes.MapPost("/accounts", CreateAccountAsync)
            .RequireAuthorization(policy => policy.RequireRole(AccountsModule.Administrator));
        routes.MapGet("/permissions", async (HttpContext context, IAuthorizationService authorization) =>
            Results.Ok(new
            {
                control = (await authorization.AuthorizeAsync(context.User, AccountsModule.Control)).Succeeded,
                import = (await authorization.AuthorizeAsync(context.User, AccountsModule.Import)).Succeeded,
                passwordChangeRecommended = context.User.HasClaim(AccountsModule.InitialPasswordSession, "true")
            })).RequireAuthorization();
    }

    private static async Task<IResult> LoginAsync(
        Credentials input, HttpContext context, AccountService accounts, CancellationToken cancellationToken)
    {
        bool local = IsLocal(context);
        if (!context.Request.IsHttps && !local)
        {
            return Results.Unauthorized();
        }

        AccountService.Login? account = await accounts.AuthenticateAsync(input.Username, input.Password, cancellationToken);
        if (account is null)
        {
            return Results.Unauthorized();
        }

        List<Claim> claims = [new(ClaimTypes.Name, account.Username), new(ClaimTypes.Role, account.Role)];
        if (account.MustChange)
        {
            claims.Add(new Claim(AccountsModule.InitialPasswordSession, "true"));
        }
        ClaimsIdentity identity = new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme);
        await context.SignInAsync(new ClaimsPrincipal(identity));
        return Results.NoContent();
    }

    private static async Task<IResult> ChangeInitialPasswordAsync(
        InitialPassword input, HttpContext context, AccountService accounts, CancellationToken cancellationToken)
    {
        if (!IsLocal(context))
        {
            return Results.StatusCode(StatusCodes.Status403Forbidden);
        }

        AccountService.SaveResult result = await accounts.ChangeInitialPasswordAsync(input.CurrentPassword, input.NewPassword, cancellationToken);
        return MapSaveResult(result, StatusCodes.Status204NoContent);
    }

    private static async Task<IResult> CreateAccountAsync(
        NewAccount input, AccountService accounts, CancellationToken cancellationToken)
    {
        AccountService.SaveResult result = await accounts.CreateAccountAsync(input.Username, input.Password, input.Role, cancellationToken);
        return MapSaveResult(result, StatusCodes.Status201Created);
    }

    private static IResult MapSaveResult(AccountService.SaveResult result, int successStatus) => result switch
    {
        AccountService.SaveResult.Saved => Results.StatusCode(successStatus),
        AccountService.SaveResult.Invalid => Results.BadRequest(),
        AccountService.SaveResult.Unauthorized => Results.Unauthorized(),
        AccountService.SaveResult.Conflict => Results.Conflict(),
        _ => throw new ArgumentOutOfRangeException(nameof(result))
    };

    private static bool IsLocal(HttpContext context) =>
        context.Connection.RemoteIpAddress is { } address && IPAddress.IsLoopback(address)
        && (context.Request.Host.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase)
            || (IPAddress.TryParse(context.Request.Host.Host.Trim('[', ']'), out IPAddress? host) && IPAddress.IsLoopback(host)));

    private sealed record Credentials(string? Username, string? Password);
    private sealed record InitialPassword(string? CurrentPassword, string? NewPassword);
    private sealed record NewAccount(string? Username, string? Password, string? Role);
}
