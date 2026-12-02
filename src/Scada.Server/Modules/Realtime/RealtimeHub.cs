using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace Scada.Server.Modules.Realtime;

[Authorize]
internal sealed class RealtimeHub : Hub;
