using FitPlatform.Domain.Enums;

namespace FitPlatform.Application.DTOs.Payment;

public class CreateProviderSubscriptionRequest
{
    public Guid LocalSubscriptionId { get; set; }
    public Guid TrainerId { get; set; }
    public Guid PlanId { get; set; }
    public string PlanName { get; set; } = string.Empty;
    public BillingFrequency BillingCycle { get; set; }
    public int AmountInCents { get; set; }
    public string PayerEmail { get; set; } = string.Empty;
    public string? PayerName { get; set; }
    public string? Phone { get; set; }
    public string? TaxId { get; set; }
    public string? ExistingCustomerId { get; set; }
    public string ProductId { get; set; } = string.Empty;
    public string ExternalId { get; set; } = string.Empty;
    public Dictionary<string, string> Metadata { get; set; } = new();
}

public class ProviderSubscriptionCreated
{
    public string? ProviderSubscriptionId { get; set; }
    public string? ProviderCheckoutId { get; set; }
    public string? ProviderCustomerId { get; set; }
    public string? CheckoutUrl { get; set; }
    public string RawPayload { get; set; } = "{}";
}

/// <summary>GET /v2/products/get</summary>
public class ProviderProduct
{
    public string Id { get; set; } = string.Empty;
    public int PriceInCents { get; set; }
    /// <summary>WEEKLY, MONTHLY, QUARTERLY, SEMIANNUALLY, ANNUALLY ou null (avulso).</summary>
    public string? Cycle { get; set; }
    public string? Status { get; set; }
}

/// <summary>GET /v2/subscriptions/get</summary>
public class ProviderSubscriptionDetails
{
    public string Id { get; set; } = string.Empty;
    /// <summary>PENDING, ACTIVE ou CANCELLED.</summary>
    public string Status { get; set; } = string.Empty;
    public int? AmountInCents { get; set; }
    public string? CheckoutId { get; set; }
    public string? CustomerId { get; set; }
    public bool? DevMode { get; set; }
    public string RawPayload { get; set; } = "{}";
}

/// <summary>GET /v2/subscriptions/checkouts/get</summary>
public class ProviderCheckoutDetails
{
    public string Id { get; set; } = string.Empty;
    /// <summary>PENDING, EXPIRED, CANCELLED, PAID, REFUNDED, REDEEMED.</summary>
    public string Status { get; set; } = string.Empty;
    public int? AmountInCents { get; set; }
    public int? PaidAmountInCents { get; set; }
    public List<string> ProductIds { get; set; } = new();
    public string? Url { get; set; }
    public string RawPayload { get; set; } = "{}";
}

public class ChangeProviderSubscriptionPlanRequest
{
    public string ProviderSubscriptionId { get; set; } = string.Empty;
    public string ProductId { get; set; } = string.Empty;
    public int Quantity { get; set; } = 1;
}

public static class ProviderCycles
{
    public static string ToProviderCycle(BillingFrequency cycle) => cycle switch
    {
        BillingFrequency.Quarterly => "QUARTERLY",
        BillingFrequency.Semiannual => "SEMIANNUALLY",
        BillingFrequency.Yearly => "ANNUALLY",
        _ => "MONTHLY"
    };
}
