using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization.Metadata;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ApplicationModels;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.AspNetCore.Mvc.Filters;

namespace Scada.Server.Api;

internal static class ScadaControllers
{
    public static void AddScadaControllers(this IServiceCollection services)
    {
        services.ConfigureHttpJsonOptions(options => options.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase);
        services.AddControllers(options =>
            {
                options.Filters.Add<InvalidRequestFilter>();
                options.Conventions.Add(new ApiDocumentConvention());
                options.ModelBinderProviders.Insert(0, new QueryScalarBinderProvider());
                options.SuppressImplicitRequiredAttributeForNonNullableReferenceTypes = true;
            })
            .AddJsonOptions(options => options.JsonSerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase)
            .ConfigureApplicationPartManager(manager => manager.FeatureProviders.Add(new InternalControllerFeatureProvider()));
        services.AddOpenApi(options =>
        {
            options.CreateSchemaReferenceId = SchemaName;
            options.AddDocumentTransformer((document, _, _) =>
            {
                SortPaths(document);
                return Task.CompletedTask;
            });
        });
    }

    /// <summary>
    /// 路徑與標籤依字元序排列：Controller 探索順序會因作業系統不同，排序後契約檔在 Windows 與 CI 上一致。
    /// </summary>
    internal static void SortPaths(OpenApiDocument document)
    {
        KeyValuePair<string, IOpenApiPathItem>[] sorted = [.. document.Paths.OrderBy(path => path.Key, StringComparer.Ordinal)];
        document.Paths.Clear();
        foreach ((string key, IOpenApiPathItem item) in sorted)
        {
            document.Paths.Add(key, item);
        }
        if (document.Tags is { Count: > 0 } tags)
        {
            document.Tags = new SortedSet<OpenApiTag>(tags, Comparer<OpenApiTag>.Create(
                (left, right) => string.CompareOrdinal(left.Name, right.Name)));
        }
    }

    private sealed class InternalControllerFeatureProvider : ControllerFeatureProvider
    {
        protected override bool IsController(TypeInfo typeInfo) =>
            typeInfo.Assembly == typeof(ScadaControllers).Assembly
            && typeInfo.IsNotPublic && !typeInfo.IsAbstract && !typeInfo.ContainsGenericParameters
            && typeInfo.IsDefined(typeof(ControllerAttribute))
            && typeof(ControllerBase).IsAssignableFrom(typeInfo.AsType());
    }

    /// <summary>巢狀型別以外層類別名稱為前綴（例如 SiteConfigurationServiceEdit），避免各模組同名的 Edit、Create 互相覆蓋。</summary>
    private static string? SchemaName(JsonTypeInfo type)
    {
        string? name = OpenApiOptions.CreateDefaultSchemaReferenceId(type);
        return name is null || type.Type.DeclaringType is not Type owner ? name : owner.Name + name;
    }

    /// <summary>所有 Controller 都列入 OpenAPI 文件（未標 [ApiController] 時預設不列入）。</summary>
    private sealed class ApiDocumentConvention : IApplicationModelConvention
    {
        public void Apply(ApplicationModel application)
        {
            foreach (ControllerModel controller in application.Controllers)
            {
                controller.ApiExplorer.IsVisible = true;
            }
        }
    }

    private sealed class InvalidRequestFilter : IActionFilter
    {
        public void OnActionExecuting(ActionExecutingContext context)
        {
            if (!context.ModelState.IsValid)
            {
                context.Result = new BadRequestResult();
            }
        }

        public void OnActionExecuted(ActionExecutedContext context)
        {
        }
    }
}
