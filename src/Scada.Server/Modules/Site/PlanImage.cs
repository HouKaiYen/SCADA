namespace Scada.Server.Modules.Site;

/// <summary>依檔案內容（不看副檔名與宣告的類型）判斷平面圖格式並讀出尺寸，支援 PNG 與 JPEG。</summary>
internal static class PlanImage
{
    /// <summary>單張平面圖的大小上限。</summary>
    public const int MaxBytes = 20 * 1024 * 1024;

    public const string Png = "image/png";
    public const string Jpeg = "image/jpeg";

    private static readonly byte[] PngSignature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    /// <summary>檔案是完整的 PNG 或 JPEG 且有合理尺寸時回傳格式與尺寸，否則回傳 null。</summary>
    public static (string MediaType, int Width, int Height)? Read(ReadOnlySpan<byte> bytes)
    {
        if (bytes.StartsWith(PngSignature))
        {
            return ReadPng(bytes);
        }

        return bytes.Length > 2 && bytes[0] == 0xFF && bytes[1] == 0xD8 ? ReadJpeg(bytes) : null;
    }

    private static (string, int, int)? ReadPng(ReadOnlySpan<byte> bytes)
    {
        // 簽章後第一個區塊必須是 IHDR（13 位元組），且檔案以 IEND 結尾。
        if (bytes.Length < 8 + 25 + 12 || !bytes.Slice(12, 4).SequenceEqual("IHDR"u8)
            || !bytes[^12..].SequenceEqual(new byte[] { 0, 0, 0, 0, 0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82 }))
        {
            return null;
        }

        int width = ReadInt32(bytes[16..]);
        int height = ReadInt32(bytes[20..]);
        return width > 0 && height > 0 ? (Png, width, height) : null;
    }

    private static (string, int, int)? ReadJpeg(ReadOnlySpan<byte> bytes)
    {
        // 逐段尋找影格標頭（SOF），並要求檔案以 EOI 結尾。
        if (bytes.Length < 4 || bytes[^2] != 0xFF || bytes[^1] != 0xD9)
        {
            return null;
        }

        int offset = 2;
        while (offset + 4 <= bytes.Length)
        {
            if (bytes[offset] != 0xFF)
            {
                return null;
            }

            byte marker = bytes[offset + 1];
            if (marker == 0xFF)
            {
                offset++;
                continue;
            }

            int length = (bytes[offset + 2] << 8) | bytes[offset + 3];
            bool frame = marker is >= 0xC0 and <= 0xCF and not 0xC4 and not 0xC8 and not 0xCC;
            if (frame)
            {
                if (length < 8 || offset + 9 > bytes.Length)
                {
                    return null;
                }

                int height = (bytes[offset + 5] << 8) | bytes[offset + 6];
                int width = (bytes[offset + 7] << 8) | bytes[offset + 8];
                return width > 0 && height > 0 ? (Jpeg, width, height) : null;
            }

            if (length < 2)
            {
                return null;
            }

            offset += 2 + length;
        }

        return null;
    }

    private static int ReadInt32(ReadOnlySpan<byte> bytes) =>
        (bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3];
}
