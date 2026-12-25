using Microsoft.OpenApi;
using Scada.Server.Api;

namespace Scada.Server.Tests.Architecture;

// API 契約檔要在任何作業系統產生相同內容，CI 才能比對是否已重新產生。
public sealed class OpenApiOrderingTests
{
    [Fact]
    public void PathsAreSortedOrdinally()
    {
        OpenApiDocument document = new()
        {
            Paths = new OpenApiPaths
            {
                ["/api/sessions"] = new OpenApiPathItem(),
                ["/api/alarms/{id}"] = new OpenApiPathItem(),
                ["/api/alarms"] = new OpenApiPathItem(),
                ["/api/point-previews"] = new OpenApiPathItem(),
            },
        };

        ScadaControllers.SortPaths(document);

        Assert.Equal(["/api/alarms", "/api/alarms/{id}", "/api/point-previews", "/api/sessions"], document.Paths.Keys);
    }

    [Fact]
    public void TagsAreSortedOrdinally()
    {
        OpenApiDocument document = new()
        {
            Paths = [],
            Tags = new HashSet<OpenApiTag>
            {
                new() { Name = "Schedule" }, new() { Name = "Equipment" }, new() { Name = "EquipmentControl" },
            },
        };

        ScadaControllers.SortPaths(document);

        Assert.Equal(["Equipment", "EquipmentControl", "Schedule"], document.Tags!.Select(tag => tag.Name));
    }
}
