using Scada.Server.Modules.DataImport;

namespace Scada.Server.Tests.DataImport;

public sealed class PointPathTests
{
    [Theory]
    [InlineData("points[3].addressId", 3)]
    [InlineData("points[12]", 12)]
    [InlineData("name", null)]
    [InlineData("points[x]", null)]
    public void ReadsThePointIndex(string key, int? expected) => Assert.Equal(expected, PointPath.Index(key));
}
