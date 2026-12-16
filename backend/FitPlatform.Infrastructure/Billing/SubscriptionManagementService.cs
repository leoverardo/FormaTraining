using FitPlatform.Application.Common;
using FitPlatform.Application.Configuration;
using FitPlatform.Application.DTOs.Payment;
using FitPlatform.Application.DTOs.Subscription;
using FitPlatform.Application.Interfaces;
using FitPlatform.Domain.Entities;
using FitPlatform.Domain.Enums;
using FitPlatform.Infrastructure.Data;
using FitPlatform.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace FitPlatform.Infrastructure.Billing;

/// <summary>Assinatura do trainer: consulta, cancelamento no fim do período, desfazer e troca de plano agendada.</summary>
public class SubscriptionManagementService
{
    private readonly AppDbContext _db;
    private readonly IPaymentProvider _provider;
    private readonly PaymentService _payments;
    private readonly BillingCatalogService _catalog;
    private readonly PlanFeatureService _features;
    private readonly IEmailService _email;
    private readonly IDateTimeProvider _clock;
    private readonly BillingOptions _billing;
    private readonly ILogger<SubscriptionManagementService> _logger;

    public SubscriptionManagementService(
        AppDbContext db,
        IPaymentProvider provider,
        PaymentService payments,
        BillingCatalogService catalog,
        PlanFeatureService features,
        IEmailService email,
        IDateTimeProvider clock,
        IOptions<BillingOptions> billing,
        ILogger<SubscriptionManagementService> logger)
    {
        _db = db;
        _provider = provider;
        _payments = payments;
        _catalog = catalog;
        _features = features;
        _email = email;
        _clock = clock;
        _billing = billing.Value;
        _logger = logger;
    }

    public async Task<ApiResponse<SubscriptionResponse>> GetCurrentAsync(Guid trainerId, CancellationToken cancellationToken = default)
    {
        var now = _clock.UtcNow;
        var subscriptions = await _db.TrainerSubscriptions
            .AsNoTracking()
            .Include(s => s.PlatformPlan)
            .Include(s => s.PlatformPlanPrice)
            .Include(s => s.Payments)
            .Include(s => s.ScheduledPlanBillingOption).ThenInclude(o => o!.PlatformPlan)
            .Where(s => s.TrainerId == trainerId)
            .OrderByDescending(s => s.CreatedAt)
            .ToListAsync(cancellationToken);
        if (subscriptions.Count == 0) return ApiResponse<SubscriptionResponse>.Fail("Nenhuma assinatura encontrada.");

        // Prioridade: assinatura com acesso; senão a mais recente que não seja checkout abandonado.
        var current = subscriptions.Where(s => SubscriptionRules.HasAccess(s, now, _billing.GracePeriodDays)).OrderByDescending(s => s.EndDate).FirstOrDefault()
                      ?? subscriptions.FirstOrDefault(s => s.Status != TrainerSubscriptionStatus.Abandoned && s.Status != TrainerSubscriptionStatus.Pending)
                      ?? subscriptions[0];
        var pending = subscriptions.FirstOrDefault(s => s.Status == TrainerSubscriptionStatus.Pending
                                                        && s.CreatedAt >= now.AddHours(-_billing.PendingCheckoutTtlHours));
        var effective = SubscriptionRules.EffectiveStatus(current, now, _billing.GracePeriodDays);
        var hasAccess = SubscriptionRules.HasAccess(current, now, _billing.GracePeriodDays);

        var response = new SubscriptionResponse
        {
            Id = current.Id,
            PlanName = current.PlatformPlan.Name,
            PlanCode = current.PlatformPlan.Code,
            MonthlyPrice = current.PlatformPlan.MonthlyPrice,
            MaxActiveStudents = current.PlatformPlan.MaxActiveStudents,
            HasUnlimitedStudents = current.PlatformPlan.HasUnlimitedStudents,
            Status = current.Status.ToString(),
            EffectiveStatus = effective.ToString(),
            HasAccess = hasAccess,
            BillingCycle = current.BillingCycle.ToString(),
            CurrentCyclePrice = current.PlatformPlanPrice?.Price,
            ContractedPriceInCents = current.ContractedPriceInCents ?? (current.FinalAmountInCents > 0 ? current.FinalAmountInCents : null),
            StartDate = current.StartDate,
            EndDate = current.EndDate,
            GraceEndsAt = effective == TrainerSubscriptionStatus.PastDue ? SubscriptionRules.GraceEndsAt(current, _billing.GracePeriodDays) : null,
            CancelAtPeriodEnd = current.CancelAtPeriodEnd,
            CanUndoCancel = current.CancelAtPeriodEnd && hasAccess && current.EndDate > now,
            ScheduledPlanName = current.ScheduledPlanBillingOption?.PlatformPlan.Name,
            ScheduledPlanCode = current.ScheduledPlanBillingOption?.PlatformPlan.Code,
            ScheduledChangeDate = current.ScheduledPlanBillingOptionId.HasValue ? current.EndDate : null,
            PendingCheckoutUrl = pending?.InitPoint,
            Features = hasAccess ? await _features.GetPlanFeatureCodesAsync(current.PlatformPlanId, cancellationToken) : new List<string>(),
            MercadoPagoSubscriptionId = current.MercadoPagoSubscriptionId,
            AbacatePaySubscriptionId = current.AbacatePaySubscriptionId,
            AbacatePayCheckoutId = current.AbacatePayCheckoutId,
            CheckoutUrl = current.Status == TrainerSubscriptionStatus.Pending ? current.InitPoint : null,
            Payments = subscriptions.SelectMany(s => s.Payments)
                .Where(p => p.Status != PaymentStatus.Pending)
                .OrderByDescending(p => p.CreatedAt)
                .Take(24)
                .Select(p => new PaymentHistoryItem
                {
                    Id = p.Id,
                    Amount = p.Amount,
                    Status = p.Status.ToString(),
                    Provider = p.Provider,
                    PaidAt = p.PaidAt,
                    CreatedAt = p.CreatedAt
                }).ToList()
        };
        return ApiResponse<SubscriptionResponse>.Ok(response);
    }

    /// <summary>Cancela a recorrência na AbacatePay (imediato e irreversível lá) e mantém o acesso até o EndDate.</summary>
    public async Task<ApiResponse> CancelAtPeriodEndAsync(Guid trainerId, CancellationToken cancellationToken = default)
    {
        var sub = await LoadAccessSubscriptionAsync(trainerId, cancellationToken);
        if (sub == null) return ApiResponse.Fail("Nenhuma assinatura ativa para cancelar.");
        if (sub.CancelAtPeriodEnd) return ApiResponse.Ok("O cancelamento já está agendado.");

        if (!string.IsNullOrWhiteSpace(sub.AbacatePaySubscriptionId))
        {
            try
            {
                await _provider.CancelSubscriptionAsync(sub.AbacatePaySubscriptionId, cancellationToken);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Falha ao cancelar a recorrência {ProviderSubscriptionId} na AbacatePay.", sub.AbacatePaySubscriptionId);
                return ApiResponse.Fail("Não foi possível cancelar agora. Tente novamente em instantes.");
            }
        }

        var now = _clock.UtcNow;
        sub.CancelAtPeriodEnd = true;
        sub.CancelRequestedAt = now;
        sub.ScheduledPlanBillingOptionId = null;
        sub.ScheduledChangeRequestedAt = null;
        sub.UpdatedAt = now;
        await _db.SaveChangesAsync(cancellationToken);

        try
        {
            await _email.SendCancellationScheduledAsync(sub.Trainer.User.Email, sub.Trainer.User.Name, sub.PlatformPlan.Name, sub.EndDate);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Falha ao enviar e-mail de cancelamento agendado. Subscription={SubscriptionId}", sub.Id);
        }
        return ApiResponse.Ok($"Cancelamento agendado. Seu acesso continua até {sub.EndDate:dd/MM/yyyy}.");
    }

    /// <summary>
    /// Desfaz o cancelamento. Como a recorrência já foi encerrada na AbacatePay, cria uma nova assinatura:
    /// cobra agora e soma o período restante (novo EndDate = EndDate atual + 1 ciclo).
    /// </summary>
    public async Task<ApiResponse<SubscriptionResponse>> UndoCancelAsync(Guid trainerId, CancellationToken cancellationToken = default)
    {
        var sub = await LoadAccessSubscriptionAsync(trainerId, cancellationToken);
        if (sub == null || !sub.CancelAtPeriodEnd)
            return ApiResponse<SubscriptionResponse>.Fail("Não há cancelamento agendado para desfazer.");
        if (sub.EndDate <= _clock.UtcNow)
            return ApiResponse<SubscriptionResponse>.Fail("O período pago já terminou. Assine novamente.");

        // Assinaturas legadas (BASIC migradas) usam a opção do plano atual no mesmo ciclo.
        var option = sub.PlanBillingOption
                     ?? await _db.PlanBillingOptions.FirstOrDefaultAsync(o => o.PlatformPlanId == sub.PlatformPlanId && o.BillingCycle == sub.BillingCycle && o.IsActive, cancellationToken);
        if (option == null) return ApiResponse<SubscriptionResponse>.Fail("Plano indisponível no momento.", [BillingErrorCodes.PlanUnavailable]);

        return await _payments.CreateSubscriptionCoreAsync(trainerId, new CreateSubscriptionRequest
        {
            PlatformPlanId = option.PlatformPlanId,
            BillingCycle = option.BillingCycle
        }, sub.Id, cancellationToken);
    }

    /// <summary>Agenda a troca de plano (mesmo ciclo) para a próxima renovação via change-plan da AbacatePay. Sem proporcional.</summary>
    public async Task<ApiResponse<SubscriptionResponse>> SchedulePlanChangeAsync(Guid trainerId, SchedulePlanChangeRequest request, CancellationToken cancellationToken = default)
    {
        var sub = await LoadAccessSubscriptionAsync(trainerId, cancellationToken);
        if (sub == null) return ApiResponse<SubscriptionResponse>.Fail("Nenhuma assinatura ativa.");
        if (sub.CancelAtPeriodEnd) return ApiResponse<SubscriptionResponse>.Fail("Desfaça o cancelamento antes de trocar de plano.");
        if (string.IsNullOrWhiteSpace(sub.AbacatePaySubscriptionId))
            return ApiResponse<SubscriptionResponse>.Fail("Esta assinatura não permite troca automática de plano. Fale com o suporte.");

        var target = await _db.PlatformPlans.FirstOrDefaultAsync(p => p.Id == request.PlatformPlanId && p.Active && p.IsAvailableForPurchase, cancellationToken);
        if (target == null || BillingCatalogService.IsFounderPlan(target))
            return ApiResponse<SubscriptionResponse>.Fail("Plano indisponível para troca.");
        if (target.Id == sub.PlatformPlanId)
            return await CancelScheduledPlanChangeAsync(trainerId, cancellationToken);

        var option = await _db.PlanBillingOptions.FirstOrDefaultAsync(o => o.PlatformPlanId == target.Id && o.BillingCycle == sub.BillingCycle && o.IsActive, cancellationToken);
        if (option == null)
            return ApiResponse<SubscriptionResponse>.Fail("A troca só é possível para o mesmo ciclo de cobrança da assinatura atual.");

        var verification = await _catalog.VerifyProductAsync(option, target.Code, cancellationToken);
        if (!verification.Ok) return ApiResponse<SubscriptionResponse>.Fail(verification.Error ?? "Plano indisponível no momento.", [BillingErrorCodes.PlanUnavailable]);

        try
        {
            await _provider.ChangeSubscriptionPlanAsync(new ChangeProviderSubscriptionPlanRequest
            {
                ProviderSubscriptionId = sub.AbacatePaySubscriptionId,
                ProductId = verification.ProductId!
            }, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Falha no change-plan da assinatura {ProviderSubscriptionId}.", sub.AbacatePaySubscriptionId);
            return ApiResponse<SubscriptionResponse>.Fail("Não foi possível agendar a troca agora. Tente novamente em instantes.");
        }

        sub.ScheduledPlanBillingOptionId = option.Id;
        sub.ScheduledChangeRequestedAt = _clock.UtcNow;
        sub.UpdatedAt = _clock.UtcNow;
        await _db.SaveChangesAsync(cancellationToken);
        return await GetCurrentAsync(trainerId, cancellationToken);
    }

    /// <summary>Cancela a troca agendada reapontando o change-plan para o produto atual (a AbacatePay mantém só uma troca pendente).</summary>
    public async Task<ApiResponse<SubscriptionResponse>> CancelScheduledPlanChangeAsync(Guid trainerId, CancellationToken cancellationToken = default)
    {
        var sub = await LoadAccessSubscriptionAsync(trainerId, cancellationToken);
        if (sub == null) return ApiResponse<SubscriptionResponse>.Fail("Nenhuma assinatura ativa.");
        if (!sub.ScheduledPlanBillingOptionId.HasValue) return await GetCurrentAsync(trainerId, cancellationToken);

        if (!string.IsNullOrWhiteSpace(sub.AbacatePaySubscriptionId) && !string.IsNullOrWhiteSpace(sub.ProviderProductId))
        {
            try
            {
                await _provider.ChangeSubscriptionPlanAsync(new ChangeProviderSubscriptionPlanRequest
                {
                    ProviderSubscriptionId = sub.AbacatePaySubscriptionId,
                    ProductId = sub.ProviderProductId
                }, cancellationToken);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Falha ao desfazer change-plan da assinatura {ProviderSubscriptionId}.", sub.AbacatePaySubscriptionId);
                return ApiResponse<SubscriptionResponse>.Fail("Não foi possível desfazer a troca agora. Tente novamente em instantes.");
            }
        }

        sub.ScheduledPlanBillingOptionId = null;
        sub.ScheduledChangeRequestedAt = null;
        sub.UpdatedAt = _clock.UtcNow;
        await _db.SaveChangesAsync(cancellationToken);
        return await GetCurrentAsync(trainerId, cancellationToken);
    }

    private Task<TrainerSubscription?> LoadAccessSubscriptionAsync(Guid trainerId, CancellationToken cancellationToken)
        => _db.TrainerSubscriptions
            .Include(s => s.PlatformPlan)
            .Include(s => s.PlanBillingOption)
            .Include(s => s.Trainer).ThenInclude(t => t.User)
            .Where(s => s.TrainerId == trainerId)
            .Where(SubscriptionRules.HasAccess(_clock.UtcNow, _billing.GracePeriodDays))
            .OrderByDescending(s => s.EndDate)
            .FirstOrDefaultAsync(cancellationToken);
}
