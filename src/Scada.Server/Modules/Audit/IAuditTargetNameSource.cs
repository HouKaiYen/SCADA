using Scada.Server.Modules.Communication.Bacnet;

namespace Scada.Server.Modules.Audit;

/// <summary>稽核操作的識別碼指向哪一種對象；每種對象的名稱由擁有該資料的模組提供。</summary>
internal enum AuditTargetKind { Equipment, Point, Connection, Module, Address, Schedule, Interlock, VirtualButton, ControlGroup, VirtualMeter, Camera, BacnetDevice, BacnetObject, ConfigVersion }

/// <summary>稽核模組定義、由各模組實作：把某幾種對象的識別碼批次換成目前的名稱。</summary>
internal interface IAuditTargetNameSource
{
    /// <summary>此來源負責的對象種類；每種對象只能有一個來源。</summary>
    IReadOnlyCollection<AuditTargetKind> Kinds { get; }

    /// <summary>一次查出該種對象的名稱；不存在的識別碼不在結果中（由稽核模組顯示為已刪除）。</summary>
    Task<IReadOnlyDictionary<Guid, string>> ResolveAsync(AuditTargetKind kind, IReadOnlyCollection<Guid> ids, CancellationToken token);
}
