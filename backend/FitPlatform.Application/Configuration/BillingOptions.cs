namespace FitPlatform.Application.Configuration;

public class BillingOptions
{
    public const string SectionName = "Billing";

    /// <summary>Cupons desativados no lançamento: validação retorna 404 e o campo some do frontend.</summary>
    public bool CouponsEnabled { get; set; }
    /// <summary>Vagas da oferta Fundador (PRO_FUNDADOR).</summary>
    public int FounderSlots { get; set; } = 30;
    /// <summary>Carência após o EndDate antes de expirar.</summary>
    public int GracePeriodDays { get; set; } = 5;
    /// <summary>Checkout Pending reaproveitado por até N horas; depois o job marca como Abandoned.</summary>
    public int PendingCheckoutTtlHours { get; set; } = 24;
    /// <summary>Cache do preço do produto consultado na AbacatePay.</summary>
    public int ProductPriceCacheSeconds { get; set; } = 300;
    /// <summary>Intervalo do job de ciclo de vida (horas).</summary>
    public int LifecycleJobIntervalHours { get; set; } = 24;
    public bool LifecycleJobEnabled { get; set; } = true;
}

public class ServiceSalesOptions
{
    public const string SectionName = "ServiceSales";

    /// <summary>Vendas B2C (Mercado Pago) desativadas até a migração para AbacatePay.</summary>
    public bool Enabled { get; set; }
}
