using Scada.Server.Database;

namespace Scada.Server.Modules.EquipmentControl.Writing;

/// <summary>把已受理的命令寫入設備並確認回饋；每種協定各自實作並註冊，控制服務不認識個別協定。</summary>
internal interface IPointControlWriter
{
    /// <summary>這筆命令是否由此協定寫入；每筆命令只有一個實作符合。</summary>
    bool Handles(Prepared item);

    Task WriteAsync(ScadaDbContext database, Prepared item, CancellationToken token);
}
