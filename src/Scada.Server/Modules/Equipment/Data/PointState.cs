namespace Scada.Server.Modules.Equipment;

/// <summary>多狀態點位的一個代碼：顯示文字、警報等級（1 重大、3 一般、5 提示，空值不警報）與圖示。</summary>
internal sealed record PointState(Guid PointId, long Code, string Text, short? Level = null, string? Icon = null,
    string? IconState = null, bool IsOn = false);
