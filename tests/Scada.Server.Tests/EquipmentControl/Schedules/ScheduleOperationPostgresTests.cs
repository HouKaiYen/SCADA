using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Scada.Server.Database;
using Scada.Server.Modules.Accounts;
using Scada.Server.Modules.Audit;
using Scada.Server.Modules.EquipmentControl.Schedules;
using Scada.Server.Modules.Points;
using Scada.Server.Tests.Database;

namespace Scada.Server.Tests.EquipmentControl.Schedules;

/// <summary>需要 PostgreSQL：設定 SCADA_SITE_TEST_CONNECTION 時執行。排程各操作的狀態碼、回應內容與檢查順序。</summary>
public sealed class ScheduleOperationPostgresTests
{
    private sealed record Response(int Status, string Body, string Location);

    /// <summary>整份排程的錯誤說明：errors 的空字串鍵，畫面讀取這個位置。</summary>
    private static string? Problem(Response response) => System.Text.Json.JsonElement.Parse(response.Body)
        .GetProperty("errors").GetProperty("")[0].GetString();

    [SkippableFact]
    public async Task OperationsCheckValidationThenPermissionThenRevision()
    {
        await using TemporaryDatabase temporary = await TemporaryDatabase.CreateAsync();
        Device device = new(Guid.NewGuid(), "lighting", "Fixture", "simulation");
        Point point = new(Guid.NewGuid(), device.Id, "Lamp", true, false);
        await using ScadaDbContext database = temporary.Open();
        database.AddRange(device, point);
        database.Accounts.Add(new Account { Username = "engineer", PasswordHash = "fixture", Role = AccountsModule.Engineer });
        await database.SaveChangesAsync();

        FakeTimeProvider clock = new(new DateTimeOffset(2026, 7, 1, 0, 0, 0, TimeSpan.Zero));
        IConfiguration configuration = new ConfigurationBuilder()
            .AddInMemoryCollection([new($"EquipmentControl:Points:{point.Id}:Writable", "true")]).Build();
        await using ServiceProvider services = new ServiceCollection().AddLogging().BuildServiceProvider();
        Guid id = Guid.NewGuid();
        string? summary = null;

        async Task<Response> SendAsync(
            Func<ScheduleController, Task<IResult>> send, string actor = "engineer")
        {
            await using ScadaDbContext scoped = temporary.Open();
            DefaultHttpContext http = new()
            {
                RequestServices = services,
                User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Name, actor)], "test"))
            };
            http.Response.Body = new MemoryStream();
            ScheduleController controller = new(new ScheduleService(scoped, configuration, clock, null!), null!, null!)
            {
                ControllerContext = new ControllerContext { HttpContext = http }
            };
            IResult result = await send(controller);
            await result.ExecuteAsync(http);
            summary = http.Items.TryGetValue(AuditedOperationAttribute.SummaryKey, out object? value) ? value as string : null;
            http.Response.Body.Position = 0;
            return new(http.Response.StatusCode, await new StreamReader(http.Response.Body).ReadToEndAsync(),
                http.Response.Headers.Location.ToString());
        }

        ScheduleService.Definition Weekly(Guid target) => new([new(target, Kind: "control")], [], Name: "公共區照明",
            Mode: "weekly", Days: [DayOfWeek.Monday], Entries: [new("08:00", [new(0, "set", 1)])]);
        ScheduleService.Definition past = Weekly(point.Id) with { Mode = "once", Days = null, Date = new(2020, 1, 1) };
        Task<Response> Edit(int revision, ScheduleService.Definition? definition,
            string actor = "engineer") =>
            SendAsync(controller => controller.EditAsync(id, new(revision, definition), default), actor);
        Task<Response> Publish(int revision, string actor = "engineer") =>
            SendAsync(controller => controller.PublishAsync(id, revision, default), actor);
        Task<Response> Enable(int revision, bool enabled, string actor = "engineer") =>
            SendAsync(controller => controller.SetEnabledAsync(id, revision, new(enabled), default), actor);
        Task<Response> Delete(int revision, string actor = "engineer") =>
            SendAsync(controller => controller.DeleteAsync(id, revision, default), actor);
        Task<Response> View(string actor = "engineer") =>
            SendAsync(controller => controller.GetAsync(id, default), actor);

        Assert.Equal(404, (await View()).Status);
        Assert.Equal(404, (await Publish(0)).Status);
        Assert.Equal(404, (await Enable(0, true)).Status);
        Assert.Equal(404, (await Delete(0)).Status);

        Response missing = await Edit(9, null, "ghost");
        Assert.Equal((400, "缺少排程定義"), (missing.Status, Problem(missing)));
        Assert.Equal(403, (await Edit(9, Weekly(point.Id), "ghost")).Status);
        Response unknownTarget = await Edit(9, Weekly(Guid.NewGuid()));
        Assert.Equal((400, ""), (unknownTarget.Status, unknownTarget.Body));
        Assert.Equal(409, (await Edit(9, Weekly(point.Id))).Status);

        Response created = await Edit(0, Weekly(point.Id));
        Assert.Equal((200, $$"""{"id":"{{id}}","revision":1,"enabled":false}"""), (created.Status, created.Body));
        Response view = await View();
        Assert.Equal(200, view.Status);
        Assert.StartsWith($$"""{"id":"{{id}}","revision":1,"enabled":false,"draft":{""", view.Body);
        Assert.EndsWith("\"published\":null}", view.Body);
        Assert.Equal(403, (await View("ghost")).Status);
        // 尚未發布不可啟用，停用則照常受理
        Assert.Equal(409, (await Enable(1, true)).Status);
        Assert.Equal(403, (await Publish(9, "ghost")).Status);
        Assert.Equal(409, (await Publish(9)).Status);

        Response published = await Publish(1);
        Assert.Equal(new Response(201, $$"""{"id":"{{id}}","revision":2,"enabled":false}""", $"/api/control/schedules/{id}"),
            published);
        Assert.Null(summary);

        Assert.Equal(403, (await Enable(9, true, "ghost")).Status);
        Assert.Equal(409, (await Enable(9, true)).Status);
        Response enabled = await Enable(2, true);
        Assert.Equal(200, enabled.Status);
        Assert.StartsWith($$"""{"id":"{{id}}","revision":3,"enabled":true,"draft":{""", enabled.Body);
        Assert.Contains("\"published\":{", enabled.Body);
        Response disabled = await Enable(3, false);
        Assert.StartsWith($$"""{"id":"{{id}}","revision":4,"enabled":false,""", disabled.Body);

        Assert.Equal(200, (await Edit(4, Weekly(point.Id) with { Entries = [new("09:00", [new(0, "set", 1)])] })).Status);
        Assert.Equal(201, (await Publish(5)).Status);
        Assert.NotNull(summary);
        Assert.Equal(200, (await Edit(6, past)).Status);
        // 單次時間已過先於版本檢查
        Response expired = await Publish(9);
        Assert.Equal((400, "單次排程的時間已過"), (expired.Status, Problem(expired)));

        Assert.Equal(403, (await Delete(9, "ghost")).Status);
        Assert.Equal(409, (await Delete(9)).Status);
        Response deleted = await Delete(7);
        Assert.Equal((204, ""), (deleted.Status, deleted.Body));
        Assert.Equal(404, (await View()).Status);
    }
}
