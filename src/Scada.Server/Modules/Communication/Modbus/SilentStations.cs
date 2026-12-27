using System.Collections.Concurrent;

namespace Scada.Server.Modules.Communication.Modbus;

/// <summary>
/// 記住各連線上哪些設備沒有回應、何時再試，讓斷線的設備不拖慢同一條線上的其他設備。
/// 同一條連線一次只有一輪讀取，因此單一連線的狀態不需另外鎖定。
/// </summary>
internal sealed class SilentStations
{
    private readonly ConcurrentDictionary<Guid, Line> lines = [];

    /// <summary>這條連線的狀態；連線設定改過時重新判斷，修正後立即再試。</summary>
    public Line For(ModbusConnection connection) => lines.AddOrUpdate(connection.Id,
        _ => new Line(connection), (_, line) => line.Connection == connection ? line : new Line(connection));

    /// <summary>移除不再採集的連線。</summary>
    public void Keep(IReadOnlySet<Guid> connections)
    {
        foreach (Guid id in lines.Keys.Where(id => !connections.Contains(id)))
        {
            lines.TryRemove(id, out _);
        }
    }

    internal sealed class Line(ModbusConnection connection)
    {
        /// <summary>序列線偶爾漏回應一次很常見，連續兩輪沒有回應才跳過。</summary>
        private const int MissesBeforeSkipping = 2;

        private Dictionary<Guid, Station> stations = [];

        public ModbusConnection Connection => connection;

        public Station For(ModbusDevice device) =>
            stations.TryGetValue(device.DeviceId, out Station? station) && station.Device == device
                ? station : stations[device.DeviceId] = new Station(device);

        /// <summary>一輪讀完：只有同線還有設備回應時，斷線的設備才延後再試；都沒有回應時沒有設備需要保護。</summary>
        public void Finish(IReadOnlyCollection<Station> round, DateTime now)
        {
            bool answered = round.Any(station => station.Answered);
            foreach (Station station in round)
            {
                if (!answered)
                {
                    station.RetryAt = null;
                }
                else if (station.Asked && station.Misses >= MissesBeforeSkipping)
                {
                    station.RetryAt = now.AddSeconds(connection.RetryAfterSeconds);
                }
            }

            stations = round.ToDictionary(station => station.Device.DeviceId);
        }
    }

    /// <summary>一台設備（站號）的狀態。</summary>
    internal sealed class Station(ModbusDevice device)
    {
        private readonly HashSet<(string Area, int Start)> known = [];
        private int attempts;

        public ModbusDevice Device => device;

        /// <summary>斷線的原因與確認時間；正常時為空值。</summary>
        public (CommunicationFailure Reason, DateTime At)? Failure { get; private set; }

        /// <summary>連續幾輪沒有回應。</summary>
        public int Misses { get; private set; }

        /// <summary>斷線期間下次再試的時間；空值為下一輪就試。</summary>
        public DateTime? RetryAt { get; set; }

        /// <summary>這一輪是否問過、是否有回應。</summary>
        public bool Asked { get; private set; }
        public bool Answered { get; private set; }

        public bool IsSkipped(DateTime now) => Failure is not null && RetryAt > now;

        public void Begin() => Asked = Answered = false;

        public void Reply((string Area, int Start) block)
        {
            Asked = Answered = true;
            known.Add(block);
            Failure = null;
            RetryAt = null;
            Misses = attempts = 0;
        }

        public void Silence((string Area, int Start) block)
        {
            Asked = true;
            known.Remove(block);
        }

        /// <summary>這一輪問過的位址都沒有回應。</summary>
        public void Lose(CommunicationFailure reason, DateTime at)
        {
            Failure = (reason, at);
            Misses++;
        }

        /// <summary>斷線後再試時問哪一段：優先問曾經回應過的；都沒有時各次輪流，避免一直問到不存在的位址。</summary>
        public int Probe(IReadOnlyList<(string Area, int Start)> blocks) =>
            Known(blocks) is >= 0 and int index ? index : attempts++ % blocks.Count;

        /// <summary>第一個曾經回應過的段；沒有時為 -1。</summary>
        public int Known(IReadOnlyList<(string Area, int Start)> blocks)
        {
            for (int index = 0; index < blocks.Count; index++)
            {
                if (known.Contains(blocks[index]))
                {
                    return index;
                }
            }

            return -1;
        }
    }
}
