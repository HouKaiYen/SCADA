namespace Scada.Server.Modules.Licensing;

/// <summary>採集、警報、控制、排程、連動與需量卸載能否運作；試用時間用完且沒有有效授權時為 false。</summary>
internal interface IRunPermit
{
    bool Allowed { get; }
}
