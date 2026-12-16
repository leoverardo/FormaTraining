using FitPlatform.Domain.Enums;

namespace FitPlatform.Application.DTOs.Plans;

/// <summary>Plano à venda, como o site e o onboarding exibem. Só traz ciclos com produto configurado.</summary>
public class PublicPlanResponse
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public decimal MonthlyPrice { get; set; }
    public int MaxActiveStudents { get; set; }
    public bool HasUnlimitedStudents { get; set; }
    public bool IsRecommended { get; set; }
    public bool IsFounder { get; set; }
    public List<string> Features { get; set; } = new();
    public List<PublicPlanOptionResponse> Options { get; set; } = new();
}

public class PublicPlanOptionResponse
{
    public Guid? PlatformPlanPriceId { get; set; }
    public BillingFrequency BillingCycle { get; set; }
    public string BillingCycleName { get; set; } = string.Empty;
    public int Months { get; set; }
    public int BaseAmountInCents { get; set; }
    public int FinalAmountInCents { get; set; }
    public int MonthlyEquivalentInCents { get; set; }
    public decimal SavingsPercent { get; set; }
}

public class FounderOfferResponse
{
    public bool Available { get; set; }
    public int TotalSlots { get; set; }
    public int RemainingSlots { get; set; }
    public PublicPlanResponse? Plan { get; set; }
    /// <summary>Plano oferecido quando as vagas acabam (PRO).</summary>
    public PublicPlanResponse? Fallback { get; set; }
}

public class BillingConfigResponse
{
    public bool CouponsEnabled { get; set; }
    public bool ServiceSalesEnabled { get; set; }
    public int GracePeriodDays { get; set; }
}

public class SetProviderProductRequest
{
    public string? ProviderProductId { get; set; }
}

public class BillingOptionAdminResponse
{
    public Guid Id { get; set; }
    public string PlanCode { get; set; } = string.Empty;
    public string PlanName { get; set; } = string.Empty;
    public string BillingCycle { get; set; } = string.Empty;
    public int FinalPriceInCents { get; set; }
    public bool IsActive { get; set; }
    public string? DatabaseProductId { get; set; }
    public string? EffectiveProductId { get; set; }
    public bool ConfiguredByAppSettings { get; set; }
}
