using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scada.Server.Database;

namespace Scada.Server.Modules.DataImport.DeviceTemplates;

/// <summary>自製設備設定檔的讀寫；整份儲存，以修訂號偵測多人同時修改。</summary>
internal sealed class DeviceTemplateService(ScadaDbContext database)
{
    private static OperationResult NameTaken => OperationResult.ConflictBecause("nameTaken", "已有相同型號名稱的設定檔，請改用其他名稱。");

    public async Task<DeviceTemplateView[]> ListAsync(CancellationToken token) =>
        [.. (await database.Set<DeviceTemplate>().AsNoTracking().Include(item => item.Points).OrderBy(item => item.Name)
            .ToListAsync(token)).Select(View)];

    public async Task<OperationResult> SaveAsync(Guid id, DeviceTemplateInput input, CancellationToken token)
    {
        ValidationFailure failure = DeviceTemplateRules.Validate(input);
        if (id == Guid.Empty)
        {
            failure.Add("", "識別碼不正確");
        }

        if (failure.HasErrors)
        {
            return OperationResult.Rejected(failure);
        }

        DeviceTemplate? template = await database.Set<DeviceTemplate>().Include(item => item.Points)
            .SingleOrDefaultAsync(item => item.Id == id, token);
        if ((template?.Revision ?? 0) != input.Revision)
        {
            return OperationResult.Conflict;
        }

        string name = input.Name!.Trim();
        if (await database.Set<DeviceTemplate>().AnyAsync(item => item.Id != id && item.Name == name, token))
        {
            return NameTaken;
        }

        if (template is null)
        {
            template = new DeviceTemplate { Id = id, Name = name, Protocol = input.Protocol!, SubsystemId = input.SubsystemId! };
            database.Add(template);
        }

        template.Revision++;
        template.Name = name;
        template.Protocol = input.Protocol!;
        template.SubsystemId = input.SubsystemId!;
        template.MeterKind = input.MeterKind;
        template.Loops = input.Loops;
        template.LoopStride = input.LoopStride;
        template.RegisterBlock = input.RegisterBlock;
        template.CoilBlock = input.CoilBlock;
        Replace(template, input.Points!);
        try
        {
            await database.SaveChangesAsync(token);
        }
        catch (DbUpdateConcurrencyException)
        {
            return OperationResult.Conflict;
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation
        } violation)
        {
            // 同一時間新增：名稱相同為重名，識別碼相同為他人已先儲存
            return violation.ConstraintName == DeviceTemplateConfiguration.UniqueName ? NameTaken : OperationResult.Conflict;
        }

        return OperationResult.Completed(View(template));
    }

    public async Task<OperationResult> DeleteAsync(Guid id, int revision, CancellationToken token)
    {
        DeviceTemplate? template = await database.Set<DeviceTemplate>().FindAsync([id], token);
        if (template is null)
        {
            return OperationResult.Missing;
        }

        if (template.Revision != revision)
        {
            return OperationResult.Conflict;
        }

        database.Remove(template);
        try
        {
            await database.SaveChangesAsync(token);
        }
        catch (DbUpdateConcurrencyException)
        {
            return OperationResult.Conflict;
        }

        return OperationResult.Applied;
    }

    /// <summary>點位以順序為主鍵：沿用同一順序的資料列，多的刪除、少的新增。</summary>
    private static void Replace(DeviceTemplate template, DeviceTemplatePointInput[] points)
    {
        Dictionary<int, DeviceTemplatePoint> existing = template.Points.ToDictionary(item => item.Position);
        template.Points.RemoveAll(item => item.Position >= points.Length);
        for (int index = 0; index < points.Length; index++)
        {
            DeviceTemplatePointInput input = points[index];
            if (!existing.TryGetValue(index, out DeviceTemplatePoint? point))
            {
                point = new DeviceTemplatePoint { Position = index, Name = "", Area = "", Unit = "" };
                template.Points.Add(point);
            }

            point.Name = input.Name!.Trim();
            point.Area = input.Area!;
            point.Address = input.Address;
            point.Format = input.Format;
            point.LowWordFirst = input.LowWordFirst ?? false;
            point.SwapBytes = input.SwapBytes ?? false;
            point.Decimals = input.Decimals;
            point.Unit = input.Unit ?? "";
            point.MeterItem = input.MeterItem;
            point.Writable = input.Writable ?? false;
            point.Settings = input.Settings?.GetRawText();
        }
    }

    private static DeviceTemplateView View(DeviceTemplate item) => new(item.Id, item.Revision, item.Name, item.Protocol,
        item.SubsystemId, item.MeterKind, item.Loops, item.LoopStride, item.RegisterBlock, item.CoilBlock,
        [.. item.Points.OrderBy(point => point.Position).Select(point => new DeviceTemplatePointView(point.Name, point.Area,
            point.Address, point.Format, point.LowWordFirst, point.SwapBytes, point.Decimals, point.Unit, point.MeterItem, point.Writable,
            point.Settings is null ? null : JsonSerializer.Deserialize<JsonElement>(point.Settings)))]);
}
