using Scada.Server.Database;

namespace Scada.Server.Modules.Acquisition.PointTable;

/// <summary>收集一次匯入的全部問題，包含各服務回覆的失敗原因。</summary>
internal sealed class PointTableProblemLog(ScadaDbContext database)
{
    private readonly List<PointTableProblem> problems = [];

    internal IReadOnlyList<PointTableProblem> All => problems;

    internal void Add(PointTableRow row, string message) => problems.Add(new PointTableProblem(row.Number, message));

    /// <summary>服務回覆失敗時記下原因並丟棄追蹤中的內容，讓後續設備繼續檢查。</summary>
    internal void Fail(OperationResult result, Func<string, PointTableRow> rowOf)
    {
        if (result.Status is OperationStatus.Completed or OperationStatus.Created)
        {
            return;
        }
        database.ChangeTracker.Clear();
        if (result.Data is ValidationFailure failure)
        {
            foreach ((string key, string[] messages) in failure.ToDictionary())
            {
                foreach (string message in messages)
                {
                    Add(rowOf(key), message);
                }
            }
            return;
        }
        Add(rowOf(""), result.Data is ConflictInfo conflict ? conflict.Message : "內容不正確");
    }
}
