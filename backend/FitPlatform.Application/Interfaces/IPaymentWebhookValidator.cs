using Microsoft.AspNetCore.Http;

namespace FitPlatform.Application.Interfaces;

public interface IPaymentWebhookValidator
{
    WebhookValidationResult Validate(HttpRequest request, string rawBody);
}

public enum WebhookValidationResult
{
    Valid,
    NotConfigured,
    InvalidSecret,
    InvalidSignature
}
