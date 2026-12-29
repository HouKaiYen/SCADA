using System.Globalization;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.Extensions.Primitives;

namespace Scada.Server.Api;

internal sealed class QueryScalarBinderProvider : IModelBinderProvider
{
    public IModelBinder? GetBinder(ModelBinderProviderContext context)
    {
        BindingSource? source = context.BindingInfo.BindingSource;
        if (context.Metadata.ModelType == typeof(string) && (source == BindingSource.Query || source == BindingSource.Path))
        {
            return new StringBinder();
        }
        if (source != BindingSource.Query)
        {
            return null;
        }

        Type type = Nullable.GetUnderlyingType(context.Metadata.ModelType) ?? context.Metadata.ModelType;
        if (type == typeof(int))
        {
            return new QueryScalarBinder<int>(int.TryParse);
        }
        if (type == typeof(Guid))
        {
            return new QueryScalarBinder<Guid>(Guid.TryParse);
        }
        if (type == typeof(DateTimeOffset))
        {
            return new QueryScalarBinder<DateTimeOffset>(static (string value, IFormatProvider format, out DateTimeOffset parsed) =>
                DateTimeOffset.TryParse(value, format, DateTimeStyles.AssumeUniversal | DateTimeStyles.AllowWhiteSpaces, out parsed));
        }

        return null;
    }

    private delegate bool TryParse<T>(string value, IFormatProvider format, out T parsed);

    private sealed class QueryScalarBinder<T>(TryParse<T> parse) : IModelBinder where T : struct
    {
        public Task BindModelAsync(ModelBindingContext context)
        {
            if (context.HttpContext.Request.Query.TryGetValue(context.ModelName, out StringValues values))
            {
                // Match the previous endpoint binding, including empty and repeated scalar values.
                if (parse(values.ToString(), CultureInfo.InvariantCulture, out T value))
                {
                    context.Result = ModelBindingResult.Success(value);
                }
                else
                {
                    context.ModelState.TryAddModelError(context.ModelName, "Invalid query value.");
                }
            }

            return Task.CompletedTask;
        }
    }

    private sealed class StringBinder : IModelBinder
    {
        public Task BindModelAsync(ModelBindingContext context)
        {
            ValueProviderResult result = context.ValueProvider.GetValue(context.ModelName);
            if (result != ValueProviderResult.None)
            {
                context.Result = ModelBindingResult.Success(result.Values.ToString());
            }

            return Task.CompletedTask;
        }
    }
}
