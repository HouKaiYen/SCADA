namespace Scada.Server.Modules.Licensing.LicenseFiles;

/// <summary>隨身碟根目錄的授權檔。</summary>
internal static class LicenseFile
{
    public const string Name = "scada-license.json";
    private const int MaxBytes = 8192;

    /// <summary>讀取各資料夾的授權檔；沒有、過大或讀取途中被拔除的略過。</summary>
    public static IReadOnlyList<string> ReadAll(IEnumerable<string> roots)
    {
        List<string> found = [];
        foreach (string root in roots)
        {
            try
            {
                FileInfo file = new(Path.Combine(root, Name));
                if (file is { Exists: true, Length: <= MaxBytes })
                {
                    found.Add(File.ReadAllText(file.FullName));
                }
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException)
            {
                // 隨身碟可能正好被拔除，下一輪再讀
            }
        }

        return found;
    }
}
