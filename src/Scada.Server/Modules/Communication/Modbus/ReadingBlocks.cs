
namespace Scada.Server.Modules.Communication.Modbus;

/// <summary>採集與診斷讀取的分組：把同一區段中相鄰的位址合併成一次讀取，不跨過沒有建立的位址。</summary>
internal static class ReadingBlocks
{
    public static IReadOnlyList<(int Start, int Count)> Plan(IEnumerable<int> offsets, int maxBlock)
    {
        List<(int Start, int Count)> blocks = [];
        foreach (int offset in offsets.Distinct().Order())
        {
            if (blocks.Count > 0 && blocks[^1].Start + blocks[^1].Count == offset && blocks[^1].Count < maxBlock)
            {
                blocks[^1] = (blocks[^1].Start, blocks[^1].Count + 1);
            }
            else
            {
                blocks.Add((offset, 1));
            }
        }

        return blocks;
    }
}
