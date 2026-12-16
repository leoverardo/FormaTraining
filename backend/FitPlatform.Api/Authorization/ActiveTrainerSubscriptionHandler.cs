using FitPlatform.Application.Configuration;
using FitPlatform.Application.Interfaces;
using FitPlatform.Infrastructure.Billing;
using FitPlatform.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace FitPlatform.Api.Authorization;

/// <summary>
/// Trainer com assinatura Active ou PastDue (carência) tem acesso completo. Expired/Canceled só acessa
/// perfil e assinatura (endpoints sem esta policy). Owner e demais papéis passam.
/// </summary>
public sealed class ActiveTrainerSubscriptionHandler : AuthorizationHandler<ActiveTrainerSubscriptionRequirement>
{
    private readonly AppDbContext _db;
    private readonly ICurrentUserService _currentUser;
    private readonly IDateTimeProvider _clock;
    private readonly BillingOptions _billing;

    public ActiveTrainerSubscriptionHandler(AppDbContext db, ICurrentUserService currentUser, IDateTimeProvider clock, IOptions<BillingOptions> billing)
    {
        _db = db;
        _currentUser = currentUser;
        _clock = clock;
        _billing = billing.Value;
    }

    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext context, ActiveTrainerSubscriptionRequirement requirement)
    {
        if (!string.Equals(_currentUser.Role, "Trainer", StringComparison.OrdinalIgnoreCase))
        {
            context.Succeed(requirement);
            return;
        }

        if (!_currentUser.TrainerId.HasValue) return;

        var hasAccess = await _db.TrainerSubscriptions
            .AsNoTracking()
            .Where(s => s.TrainerId == _currentUser.TrainerId.Value)
            .AnyAsync(SubscriptionRules.HasAccess(_clock.UtcNow, _billing.GracePeriodDays));

        if (hasAccess) context.Succeed(requirement);
    }
}
