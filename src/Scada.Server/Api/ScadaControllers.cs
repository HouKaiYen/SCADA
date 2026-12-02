using System.Reflection;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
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
                options.ModelBinderProviders.Insert(0, new QueryScalarBinderProvider());
                options.SuppressImplicitRequiredAttributeForNonNullableReferenceTypes = true;
            })
            .AddJsonOptions(options => options.JsonSerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase)
            .ConfigureApplicationPartManager(manager => manager.FeatureProviders.Add(new InternalControllerFeatureProvider()));
    }

    private sealed class InternalControllerFeatureProvider : ControllerFeatureProvider
    {
        protected override bool IsController(TypeInfo typeInfo) =>
            typeInfo.Assembly == typeof(ScadaControllers).Assembly
            && typeInfo.IsNotPublic && !typeInfo.IsAbstract && !typeInfo.ContainsGenericParameters
            && typeInfo.IsDefined(typeof(ControllerAttribute))
            && typeof(ControllerBase).IsAssignableFrom(typeInfo.AsType());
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
