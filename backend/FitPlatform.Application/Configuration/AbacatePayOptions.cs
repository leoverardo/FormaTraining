namespace FitPlatform.Application.Configuration;

public class AbacatePayOptions
{
    public const string SectionName = "AbacatePay";

    public string BaseUrl { get; set; } = "https://api.abacatepay.com/v2";
    public string ApiKey { get; set; } = string.Empty;
    /// <summary>Segredo definido ao criar o webhook no painel. Obrigatório fora de Development.</summary>
    public string WebhookSecret { get; set; } = string.Empty;
    /// <summary>Chave pública da AbacatePay usada no HMAC do header X-Webhook-Signature (a mesma para todas as contas).</summary>
    public string WebhookPublicKey { get; set; } = string.Empty;
    public string SuccessUrl { get; set; } = string.Empty;
    public string ReturnUrl { get; set; } = string.Empty;
    /// <summary>true quando a chave é abc_dev_ (Modo Teste). Eventos com devMode diferente são ignorados.</summary>
    public bool DevMode { get; set; }

    /// <summary>Retentativas de cobrança no cartão (retryPolicy). Padrão: 4 tentativas, 1 por dia (cabe na carência de 5 dias).</summary>
    public int RetryMaxAttempts { get; set; } = 4;
    public int RetryEveryDays { get; set; } = 1;

    /// <summary>
    /// IDs de produto por plano e ciclo: AbacatePay:Products:{CODE}:{CICLO}, ex.: AbacatePay:Products:ESSENCIAL:Monthly.
    /// Ciclos: Monthly, Quarterly, Semiannual, Yearly. Tem precedência sobre PlanBillingOptions.ProviderProductId.
    /// </summary>
    public Dictionary<string, Dictionary<string, string>> Products { get; set; } = new(StringComparer.OrdinalIgnoreCase);
}
