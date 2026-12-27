using Scada.Server.Modules.Acquisition.History;

namespace Scada.Server.Modules.Acquisition.Sampling;

/// <summary>判斷讀值是否存檔需要的設定。</summary>
/// <param name="PointIds">會寫入讀值的全部點位。</param>
/// <param name="Measurements">數值點位：每秒最多存一筆。</param>
/// <param name="States">由來源換算的狀態點位：每次變化都留存，不套用歷史儲存規則。</param>
/// <param name="Heartbeats">可靠度綁定的點位與心跳間隔；每一筆（含心跳）都要留存。</param>
internal sealed record SampleRules(IReadOnlyCollection<Guid> PointIds, IReadOnlySet<Guid> Measurements,
    IReadOnlySet<Guid> States, IReadOnlyDictionary<Guid, TimeSpan> Heartbeats);

/// <summary>
/// 全部點位的最新讀值，以及還沒存入資料庫的紀錄。讀值立即更新，存檔另外進行：
/// 狀態點位每次改變都存，數值點位由 <see cref="RecordMeasurements"/> 決定是否存一筆當時最新的讀值。
/// </summary>
internal sealed class SampleLedger
{
    /// <summary>一個點位還沒存入的紀錄；Stored 是資料庫中僅供目前值、會被取代的一筆。</summary>
    private sealed record Unsaved(PointSample? Stored, List<PointSample> Added);

    private SampleRules rules = new([], new HashSet<Guid>(), new HashSet<Guid>(), new Dictionary<Guid, TimeSpan>());
    private Dictionary<Guid, PointHistory> histories = [];
    private Dictionary<Guid, PointSample> latest = [];

    /// <summary>每個點位最後一筆已存入或等待存入的紀錄。</summary>
    private Dictionary<Guid, PointSample> recorded = [];
    private Dictionary<Guid, Unsaved> unsaved = [];

    /// <summary>已交出、還不知道是否存檔成功的紀錄。</summary>
    private Dictionary<Guid, Unsaved> saving = [];

    /// <summary>上次決定存檔之後讀過的數值點位。</summary>
    private readonly HashSet<Guid> measured = [];
    private List<PointSample> changed = [];

    public IReadOnlyDictionary<Guid, PointSample> Latest => latest;

    public bool HasUnsaved => unsaved.Count > 0;

    /// <summary>套用重讀的設定與資料庫的讀值；還沒存入的讀值較新，不以資料庫的內容覆蓋。</summary>
    public void Load(SampleRules next, IEnumerable<PointSample> stored, IReadOnlyDictionary<Guid, PointHistory> kept)
    {
        rules = next;
        histories = new(kept);
        Dictionary<Guid, PointSample> rows = stored.ToDictionary(sample => sample.PointId);
        HashSet<Guid> existing = [.. next.PointIds];
        Dictionary<Guid, PointSample> newest = new(rows);
        Dictionary<Guid, Unsaved> waiting = [];
        foreach ((Guid id, Unsaved item) in unsaved)
        {
            PointSample? row = rows.GetValueOrDefault(id);
            if (!existing.Contains(id) || row?.SampledAt >= item.Added[^1].SampledAt)
            {
                continue;
            }

            waiting[id] = new Unsaved(row is { CurrentOnly: true } ? row : null, item.Added);
            newest[id] = item.Added[^1];
            if (item.Added.FindLast(sample => !sample.CurrentOnly) is { } last)
            {
                Remember(last);
            }
        }

        measured.IntersectWith(existing);
        recorded = new(newest);
        foreach (Guid id in measured)
        {
            if (latest.TryGetValue(id, out PointSample? reading) && !(newest.GetValueOrDefault(id)?.SampledAt >= reading.SampledAt))
            {
                newest[id] = reading;
            }
        }

        unsaved = waiting;
        latest = newest;
        changed = [];
    }

    /// <summary>更新一個點位剛讀到或算出的讀值；force 表示數值沒變也要視為改變。</summary>
    public void Set(Guid pointId, double? value, string quality, DateTime now, bool force = false, string? bits = null)
    {
        PointSample? before = latest.GetValueOrDefault(pointId);
        if (force || before is null || before.Value != value || before.Quality != quality)
        {
            Show(new PointSample(pointId, After(before, now), value, quality) { Bits = bits });
        }

        if (rules.Measurements.Contains(pointId))
        {
            measured.Add(pointId);
        }
        else
        {
            Record(pointId, now, force);
        }
    }

    /// <summary>對上次之後讀過的數值點位，依儲存規則存一筆目前最新的讀值；每秒呼叫一次。</summary>
    public void RecordMeasurements(DateTime now)
    {
        foreach (Guid id in measured)
        {
            Record(id, now, force: false);
        }

        measured.Clear();
    }

    /// <summary>取出上次之後改變的讀值，依發生順序排列。</summary>
    public IReadOnlyList<PointSample> TakeChanged()
    {
        List<PointSample> taken = changed;
        changed = [];
        return taken;
    }

    /// <summary>取出等待存入的紀錄；存檔失敗時要呼叫 <see cref="RestoreUnsaved"/>，存檔有結果之前不可再取。</summary>
    public SampleBatch TakeUnsaved()
    {
        SampleBatch batch = new([], [], []);
        foreach (Unsaved item in unsaved.Values)
        {
            batch.Added.AddRange(item.Added);
            if (item.Stored is { } stored)
            {
                (EndsGoodReadings(stored, item.Added[0]) ? batch.Promoted : batch.Superseded).Add(stored);
            }
        }

        saving = unsaved;
        unsaved = [];
        return batch;
    }

    /// <summary>存檔失敗：每個點位只保留最新一筆，資料庫長時間中斷也不會越積越多。</summary>
    public void RestoreUnsaved()
    {
        foreach ((Guid id, Unsaved failed) in saving)
        {
            List<PointSample> later = unsaved.TryGetValue(id, out Unsaved? item) ? item.Added : [];
            bool keep = failed.Added.Concat(later).Any(sample => !sample.CurrentOnly);
            PointSample last = (later.Count > 0 ? later : failed.Added)[^1] with { CurrentOnly = !keep };
            unsaved[id] = new Unsaved(failed.Stored, [last]);
            recorded[id] = last;
        }

        saving = [];
    }

    /// <summary>
    /// 值或品質改變（或心跳到期）時寫一筆作為目前值，另決定這筆是否留存為歷史：
    /// 水電表與選擇要記錄的數值點依儲存週期與門檻；其他數值點只在第一筆與品質改變時；狀態點位每筆都留存。
    /// </summary>
    private void Record(Guid pointId, DateTime now, bool force)
    {
        PointSample reading = latest[pointId];
        PointSample? before = recorded.GetValueOrDefault(pointId);
        PointHistory? history = rules.States.Contains(pointId) ? null : histories.GetValueOrDefault(pointId);
        bool beats = rules.Heartbeats.TryGetValue(pointId, out TimeSpan interval);
        DateTime at = After(before, now);
        bool keep = history is not null
            ? history.Rule.Keeps(history.Kept, reading.Value, reading.Quality, at)
            : !rules.Measurements.Contains(pointId) || beats || before?.Quality != reading.Quality;
        bool unchanged = !force && before is not null && before.Value == reading.Value && before.Quality == reading.Quality
            && (!reading.Value.HasValue || !beats || at - before.SampledAt < interval);
        if (unchanged && (history is null || !keep))
        {
            return;
        }

        PointSample row = reading with { SampledAt = at, CurrentOnly = !keep };
        Enqueue(before, row);
        recorded[pointId] = row;
        if (keep)
        {
            Remember(row);
        }

        if (row != reading)
        {
            Show(row);
        }
    }

    private void Enqueue(PointSample? before, PointSample row)
    {
        if (!unsaved.TryGetValue(row.PointId, out Unsaved? item))
        {
            unsaved[row.PointId] = new Unsaved(before is { CurrentOnly: true } ? before : null, [row]);
            return;
        }

        if (item.Added[^1] is { CurrentOnly: true } last)
        {
            item.Added.RemoveAt(item.Added.Count - 1);
            if (EndsGoodReadings(last, row))
            {
                item.Added.Add(last with { CurrentOnly = false });
            }
        }

        item.Added.Add(row);
    }

    private void Show(PointSample sample)
    {
        latest[sample.PointId] = sample;
        changed.Add(sample);
    }

    private void Remember(PointSample kept)
    {
        if (histories.TryGetValue(kept.PointId, out PointHistory? history))
        {
            histories[kept.PointId] = history with { Kept = kept };
        }
    }

    /// <summary>品質改變前的最後一筆正常讀值要改為歷史，累計讀值的最後一段用量才不會少算。</summary>
    private static bool EndsGoodReadings(PointSample before, PointSample next) =>
        before.Quality == "good" && next.Quality != "good";

    /// <summary>資料庫的時間精度為微秒；同一點位的時間必須遞增。</summary>
    private static DateTime After(PointSample? before, DateTime now)
    {
        DateTime at = now.AddTicks(-(now.Ticks % TimeSpan.TicksPerMicrosecond));
        return before is not null && at <= before.SampledAt ? before.SampledAt.AddTicks(TimeSpan.TicksPerMicrosecond) : at;
    }
}
