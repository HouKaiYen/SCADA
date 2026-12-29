using Scada.Server.Modules.Licensing;

namespace Scada.Server.Tests.Licensing;

/// <summary>測試背景服務用的執行許可，預設為允許。</summary>
internal sealed class TestRunPermit : IRunPermit
{
    public bool Allowed { get; set; } = true;
}
