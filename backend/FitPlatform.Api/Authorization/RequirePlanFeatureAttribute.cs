using FitPlatform.Application.Common;
using FitPlatform.Application.Interfaces;
using FitPlatform.Infrastructure.Billing;
using FitPlatform.Infrastructure.Data;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.EntityFrameworkCore;

namespace FitPlatform.Api.Authorization;

/// <summary>
/// Exige que o plano do trainer libere o recurso. Para alunos, vale o plano do trainer deles.
/// Owner sempre passa. Resposta: 403 com errors = ["PLAN_FEATURE_REQUIRED", "&lt;FEATURE&gt;"].
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true)]
public sealed class RequirePlanFeatureAttribute : TypeFilterAttribute
{
    public const string ErrorCode = "PLAN_FEATURE_REQUIRED";

    public RequirePlanFeatureAttribute(string featureCode) : base(typeof(PlanFeatureFilter))
    {
        FeatureCode = featureCode;
        Arguments = [featureCode];
    }

    public string FeatureCode { get; }
}

public sealed class PlanFeatureFilter : IAsyncAuthorizationFilter
{
    private readonly string _featureCode;
    private readonly ICurrentUserService _currentUser;
    private readonly PlanFeatureService _features;
    private readonly AppDbContext _db;

    public PlanFeatureFilter(string featureCode, ICurrentUserService currentUser, PlanFeatureService features, AppDbContext db)
    {
        _featureCode = featureCode;
        _currentUser = currentUser;
        _features = features;
        _db = db;
    }

    public async Task OnAuthorizationAsync(AuthorizationFilterContext context)
    {
        if (context.HttpContext.User.Identity?.IsAuthenticated != true) return;

        Guid? trainerId = null;
        if (string.Equals(_currentUser.Role, "Owner", StringComparison.OrdinalIgnoreCase)) return;
        if (string.Equals(_currentUser.Role, "Trainer", StringComparison.OrdinalIgnoreCase))
        {
            trainerId = _currentUser.TrainerId;
        }
        else if (string.Equals(_currentUser.Role, "Student", StringComparison.OrdinalIgnoreCase) && _currentUser.StudentId.HasValue)
        {
            var studentId = _currentUser.StudentId.Value;
            trainerId = await _db.Students.AsNoTracking().Where(s => s.Id == studentId).Select(s => (Guid?)s.TrainerId).FirstOrDefaultAsync();
        }

        if (!trainerId.HasValue) return;
        if (await _features.HasFeatureAsync(trainerId.Value, _featureCode, context.HttpContext.RequestAborted)) return;

        context.Result = new ObjectResult(ApiResponse.Fail(
            "Este recurso está disponível no plano Pro. Faça upgrade para liberar.",
            [RequirePlanFeatureAttribute.ErrorCode, _featureCode]))
        {
            StatusCode = StatusCodes.Status403Forbidden
        };
    }
}

/// <summary>
/// Endpoint desligado por flag de configuração (ex.: ServiceSales:Enabled, Billing:CouponsEnabled).
/// Avaliado por middleware antes da autenticação: com a flag false a resposta é sempre 404.
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true)]
public sealed class FeatureFlagAttribute : Attribute
{
    public FeatureFlagAttribute(string configKey) => ConfigKey = configKey;
    public string ConfigKey { get; }
}

public static class FeatureFlagMiddleware
{
    public static IApplicationBuilder UseFeatureFlags(this IApplicationBuilder app)
        => app.Use(async (context, next) =>
        {
            var flags = context.GetEndpoint()?.Metadata.GetOrderedMetadata<FeatureFlagAttribute>();
            if (flags is { Count: > 0 })
            {
                var config = context.RequestServices.GetRequiredService<IConfiguration>();
                if (flags.Any(f => !config.GetValue<bool>(f.ConfigKey)))
                {
                    context.Response.StatusCode = StatusCodes.Status404NotFound;
                    return;
                }
            }
            await next();
        });
}
