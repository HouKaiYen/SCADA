namespace Scada.Server.Modules.EquipmentControl.Writing;

/// <summary>把已受理的命令寫入設備；每種協定各自實作並註冊，控制服務不認識個別協定。</summary>
internal interface IPointControlWriter
{
    /// <summary>這筆命令是否由此協定寫入；每筆命令只有一個實作符合。</summary>
    bool Handles(Prepared item);

    /// <summary>寫入一次。設備沒有接受時為 false；其他錯誤直接擲出。</summary>
    Task<bool> WriteAsync(Prepared item, CancellationToken token);

    /// <summary>回饋點位目前的值；沒有可用的讀值時為 null。</summary>
    Task<double?> ObserveAsync(Prepared item, CancellationToken token);
}
