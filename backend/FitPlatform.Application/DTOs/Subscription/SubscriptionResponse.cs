namespace FitPlatform.Application.DTOs.Subscription;

public class SubscriptionResponse
{
    public Guid Id { get; set; }
    public string PlanName { get; set; } = string.Empty;
    public string PlanCode { get; set; } = string.Empty;
    public decimal MonthlyPrice { get; set; }
    public int MaxActiveStudents { get; set; }
    public bool HasUnlimitedStudents { get; set; }
    /// <summary>Status gravado.</summary>
    public string Status { get; set; } = string.Empty;
    /// <summary>Status efetivo agora (considera EndDate e carência, mesmo antes do job diário).</summary>
    public string EffectiveStatus { get; set; } = string.Empty;
    public bool HasAccess { get; set; }
    public string BillingCycle { get; set; } = string.Empty;
    public decimal? CurrentCyclePrice { get; set; }
    public int? ContractedPriceInCents { get; set; }
    public DateTime StartDate { get; set; }
    public DateTime EndDate { get; set; }
    public DateTime? GraceEndsAt { get; set; }
    public bool CancelAtPeriodEnd { get; set; }
    public bool CanUndoCancel { get; set; }
    public string? ScheduledPlanName { get; set; }
    public string? ScheduledPlanCode { get; set; }
    public DateTime? ScheduledChangeDate { get; set; }
    public string? PendingCheckoutUrl { get; set; }
    public List<string> Features { get; set; } = new();
    public string? MercadoPagoSubscriptionId { get; set; }
    public string? AbacatePaySubscriptionId { get; set; }
    public string? AbacatePayCheckoutId { get; set; }
    public string? CheckoutUrl { get; set; }
    public List<PaymentHistoryItem> Payments { get; set; } = new();
}

public class PaymentHistoryItem
{
    public Guid Id { get; set; }
    public decimal Amount { get; set; }
    public string Status { get; set; } = string.Empty;
    public string Provider { get; set; } = string.Empty;
    public DateTime? PaidAt { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class SchedulePlanChangeRequest
{
    public Guid PlatformPlanId { get; set; }
}
