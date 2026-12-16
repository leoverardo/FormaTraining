using System.Security.Cryptography;
using System.Text;
using FitPlatform.Application.Configuration;
using FitPlatform.Application.Interfaces;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Options;

namespace FitPlatform.Infrastructure.Services;

/// <summary>
/// Validação do webhook da AbacatePay (docs: /pages/notificacoes/seguranca).
/// 1) Segredo: enviado no header X-Webhook-Secret (e também em ?webhookSecret=). É ele que prova a origem.
/// 2) Assinatura: X-Webhook-Signature = base64(HMAC-SHA256(corpo bruto, chave pública da AbacatePay)).
///    A chave é pública e igual para todas as contas: garante integridade, não autenticidade.
/// Mesmo válido, o webhook é só um gatilho: o estado é confirmado na API antes de qualquer mudança.
/// </summary>
public class AbacatePayWebhookValidator : IPaymentWebhookValidator
{
    private readonly AbacatePayOptions _options;

    public AbacatePayWebhookValidator(IOptions<AbacatePayOptions> options)
    {
        _options = options.Value;
    }

    public WebhookValidationResult Validate(HttpRequest request, string rawBody)
    {
        if (string.IsNullOrWhiteSpace(_options.WebhookSecret) || string.IsNullOrWhiteSpace(_options.WebhookPublicKey))
            return WebhookValidationResult.NotConfigured;

        var secret = request.Headers["X-Webhook-Secret"].FirstOrDefault();
        if (string.IsNullOrEmpty(secret))
            secret = request.Query["webhookSecret"].FirstOrDefault();
        if (string.IsNullOrEmpty(secret) || !FixedTimeEquals(secret, _options.WebhookSecret))
            return WebhookValidationResult.InvalidSecret;

        var signature = request.Headers["X-Webhook-Signature"].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(signature))
            return WebhookValidationResult.InvalidSignature;

        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(_options.WebhookPublicKey));
        var expected = Convert.ToBase64String(hmac.ComputeHash(Encoding.UTF8.GetBytes(rawBody)));
        return FixedTimeEquals(expected, signature.Trim())
            ? WebhookValidationResult.Valid
            : WebhookValidationResult.InvalidSignature;
    }

    private static bool FixedTimeEquals(string a, string b)
    {
        var ha = SHA256.HashData(Encoding.UTF8.GetBytes(a));
        var hb = SHA256.HashData(Encoding.UTF8.GetBytes(b));
        return CryptographicOperations.FixedTimeEquals(ha, hb);
    }
}
