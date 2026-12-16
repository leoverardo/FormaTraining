namespace FitPlatform.Application.Configuration;

/// <summary>
/// LEGADO — usado apenas pelas vendas B2C (ServiceSalesService), que estão desativadas por
/// ServiceSales:Enabled = false. Pendente de migração para AbacatePay. Não usar em código novo.
/// </summary>
public class MercadoPagoOptions
{
    public const string SectionName = "MercadoPago";

    public string AccessToken { get; set; } = string.Empty;
    public string PublicKey { get; set; } = string.Empty;
    public string WebhookSecret { get; set; } = string.Empty;
    public string NotificationUrl { get; set; } = string.Empty;
    public string SuccessUrl { get; set; } = string.Empty;
    public string FailureUrl { get; set; } = string.Empty;
    public string PendingUrl { get; set; } = string.Empty;
}
