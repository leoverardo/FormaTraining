using FitPlatform.Domain.Common;
using FitPlatform.Domain.Enums;

namespace FitPlatform.Domain.Entities;

public class TrainerSubscription : BaseEntity
{
    public Guid TrainerId { get; set; }
    public Guid? TrainerOnboardingId { get; set; }
    public Guid PlatformPlanId { get; set; }
    public Guid? PlatformPlanPriceId { get; set; }
    public BillingFrequency BillingCycle { get; set; } = BillingFrequency.Monthly;
    public TrainerSubscriptionStatus Status { get; set; } = TrainerSubscriptionStatus.Pending;
    public DateTime StartDate { get; set; }
    public DateTime EndDate { get; set; }
    public string Provider { get; set; } = "AbacatePay";
    public int BaseAmountInCents { get; set; }
    public int CycleDiscountAmountInCents { get; set; }
    public int CouponDiscountAmountInCents { get; set; }
    public int FinalAmountInCents { get; set; }
    public string? CouponCodeApplied { get; set; }
    public string? AbacatePayCustomerId { get; set; }
    public string? AbacatePayCheckoutId { get; set; }
    public string? AbacatePaySubscriptionId { get; set; }
    public string? MercadoPagoSubscriptionId { get; set; }
    public string? MercadoPagoPayerId { get; set; }
    public string? InitPoint { get; set; }
    public string? LastPaymentStatus { get; set; }

    /// <summary>Opção de cobrança do catálogo usada na contratação.</summary>
    public Guid? PlanBillingOptionId { get; set; }
    /// <summary>Produto da AbacatePay com que a assinatura foi criada (nunca muda, exceto por change-plan aplicado).</summary>
    public string? ProviderProductId { get; set; }
    /// <summary>Valor contratado por ciclo, em centavos. As renovações são conferidas contra ele.</summary>
    public int? ContractedPriceInCents { get; set; }

    public bool CancelAtPeriodEnd { get; set; }
    public DateTime? CancelRequestedAt { get; set; }
    public DateTime? CanceledAt { get; set; }
    public DateTime? PastDueSince { get; set; }
    public DateTime? ExpiredAt { get; set; }
    public DateTime? AbandonedAt { get; set; }

    /// <summary>Timestamp do último evento do provider aplicado; eventos mais antigos são ignorados.</summary>
    public DateTime? LastProviderEventAt { get; set; }

    /// <summary>Troca de plano agendada para a próxima renovação (change-plan da AbacatePay).</summary>
    public Guid? ScheduledPlanBillingOptionId { get; set; }
    public DateTime? ScheduledChangeRequestedAt { get; set; }

    /// <summary>Assinatura que esta substitui (desfazer cancelamento).</summary>
    public Guid? ReplacesSubscriptionId { get; set; }

    /// <summary>Plano original antes da migração BASIC → PRO (permite o Down da migration).</summary>
    public Guid? LegacyPlatformPlanId { get; set; }

    public Trainer Trainer { get; set; } = null!;
    public PlatformPlan PlatformPlan { get; set; } = null!;
    public PlatformPlanPrice? PlatformPlanPrice { get; set; }
    public PlanBillingOption? PlanBillingOption { get; set; }
    public PlanBillingOption? ScheduledPlanBillingOption { get; set; }
    public ICollection<TrainerPayment> Payments { get; set; } = new List<TrainerPayment>();
}
