namespace Scada.Server.Modules.Communication.Modbus;

/// <summary>位址輸入的解析與檢查，不查資料庫。</summary>
internal static class ModbusAddressRules
{
    private const int MaxBatch = 500;

    private const int MaxNoteLength = 200;

    internal sealed record Wanted(string Area, int Offset, string Note, Guid? Id);

    /// <summary>
    /// 把逐列或起訖區間的輸入轉成要新增的位址；整批不可用的問題記在 failure，
    /// 單列看不懂的記在 errors、其餘照常新增。
    /// </summary>
    public static (List<Wanted> Addresses, List<object> Errors) Read(ModbusAddressInput input, ValidationFailure failure)
    {
        List<Wanted> wanted = [];
        List<object> errors = [];
        if (input.Rows is { } rows)
        {
            if (rows.Length is 0 or > MaxBatch)
            {
                failure.Add("rows", $"單次最多 {MaxBatch} 個位址");
            }

            for (int index = 0; index < rows.Length && !failure.HasErrors; index++)
            {
                string cell = rows[index]?.Address?.Trim() ?? "";
                if (ModbusReference.Parse(cell) is not { } parsed)
                {
                    // 第一列看不懂時視為標題列，不回報。
                    if (index != 0)
                    {
                        errors.Add(new { line = index + 1, message = $"位址「{cell}」不正確" });
                    }

                    continue;
                }

                wanted.Add(new(parsed.Area, parsed.Offset, Clean(rows[index].Note), rows[index].Id));
            }
        }
        else
        {
            string note = Clean(input.Note);
            if (ModbusReference.Parse(input.From?.Trim() ?? "") is not { } start)
            {
                failure.Add("from", "位址須為 00001、10001、30001、40001 這類格式");
            }
            else if (ModbusReference.Parse(string.IsNullOrWhiteSpace(input.To) ? input.From!.Trim() : input.To.Trim()) is not { } end)
            {
                failure.Add("to", "位址須為 00001、10001、30001、40001 這類格式");
            }
            else if (start.Area != end.Area)
            {
                failure.Add("to", "起訖位址須在同一區段（首碼相同）");
            }
            else if (end.Offset < start.Offset)
            {
                failure.Add("to", "結束位址不可小於起始位址");
            }
            else if (end.Offset - start.Offset + 1 > MaxBatch)
            {
                failure.Add("to", $"單次最多 {MaxBatch} 個位址");
            }
            else
            {
                int count = end.Offset - start.Offset + 1;
                wanted.AddRange(Enumerable.Range(start.Offset, count)
                    .Select(offset => new Wanted(start.Area, offset, count == 1 ? note : "", null)));
            }
        }

        if (!failure.HasErrors && wanted.Any(item => item.Note.Length > MaxNoteLength))
        {
            AddNoteTooLong(failure);
        }

        return (wanted, errors);
    }

    /// <summary>單一備註去除前後空白後的內容；超過長度時記在 failure。</summary>
    public static string ReadNote(string? input, ValidationFailure failure)
    {
        string note = Clean(input);
        if (note.Length > MaxNoteLength)
        {
            AddNoteTooLong(failure);
        }

        return note;
    }

    private static string Clean(string? note) => note?.Trim() ?? "";

    private static void AddNoteTooLong(ValidationFailure failure) => failure.Add("note", $"備註不可超過 {MaxNoteLength} 字");
}
