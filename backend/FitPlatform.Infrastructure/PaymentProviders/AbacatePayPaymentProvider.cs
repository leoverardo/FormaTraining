using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using FitPlatform.Application.Configuration;
using FitPlatform.Application.DTOs.Payment;
using FitPlatform.Application.Interfaces;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace FitPlatform.Infrastructure.PaymentProviders;

/// <summary>
/// Cliente da API v2 da AbacatePay (https://docs.abacatepay.com). Endpoints usados:
/// customers/create, subscriptions/create, subscriptions/get, subscriptions/checkouts/get,
/// subscriptions/cancel, subscriptions/change-plan e products/get.
/// O ambiente (Modo Teste ou produção) é decidido pela chave (abc_dev_ / abc_prod_).
/// </summary>
public class AbacatePayPaymentProvider : IPaymentProvider
{
    private readonly HttpClient _httpClient;
    private readonly AbacatePayOptions _options;
    private readonly ILogger<AbacatePayPaymentProvider> _logger;

    public AbacatePayPaymentProvider(HttpClient httpClient, IOptions<AbacatePayOptions> options, ILogger<AbacatePayPaymentProvider> logger)
    {
        _httpClient = httpClient;
        _options = options.Value;
        _logger = logger;
        _httpClient.BaseAddress = new Uri(_options.BaseUrl.TrimEnd('/') + "/");
        _httpClient.Timeout = TimeSpan.FromSeconds(20);
    }

    public async Task<ProviderSubscriptionCreated> CreateSubscriptionAsync(CreateProviderSubscriptionRequest request, CancellationToken cancellationToken = default)
    {
        var customerId = request.ExistingCustomerId ?? await CreateCustomerAsync(request, cancellationToken);

        var payload = new
        {
            items = new[] { new { id = request.ProductId, quantity = 1 } },
            customerId,
            externalId = request.ExternalId,
            returnUrl = _options.ReturnUrl,
            completionUrl = _options.SuccessUrl,
            metadata = request.Metadata,
            methods = new[] { "CARD" },
            retryPolicy = new
            {
                maxRetry = Math.Clamp(_options.RetryMaxAttempts, 1, 10),
                retryEvery = Math.Clamp(_options.RetryEveryDays, 1, 30)
            }
        };

        var raw = await SendAsync(HttpMethod.Post, "subscriptions/create", payload, cancellationToken);
        using var doc = JsonDocument.Parse(raw);
        var data = doc.RootElement.GetProperty("data");
        return new ProviderSubscriptionCreated
        {
            ProviderSubscriptionId = GetString(data, "subscriptionId"),
            ProviderCheckoutId = GetString(data, "id"),
            ProviderCustomerId = customerId,
            CheckoutUrl = GetString(data, "url"),
            RawPayload = raw
        };
    }

    public async Task<ProviderProduct?> GetProductAsync(string productId, CancellationToken cancellationToken = default)
    {
        var raw = await SendAsync(HttpMethod.Get, $"products/get?id={Uri.EscapeDataString(productId)}", null, cancellationToken, allowNotFound: true);
        if (raw == null) return null;
        using var doc = JsonDocument.Parse(raw);
        if (!doc.RootElement.TryGetProperty("data", out var data) || data.ValueKind != JsonValueKind.Object) return null;
        return new ProviderProduct
        {
            Id = GetString(data, "id") ?? productId,
            PriceInCents = GetInt(data, "price") ?? 0,
            Cycle = GetString(data, "cycle"),
            Status = GetString(data, "status")
        };
    }

    public async Task<ProviderSubscriptionDetails?> GetSubscriptionAsync(string providerSubscriptionId, CancellationToken cancellationToken = default)
    {
        var raw = await SendAsync(HttpMethod.Get, $"subscriptions/get?id={Uri.EscapeDataString(providerSubscriptionId)}", null, cancellationToken, allowNotFound: true);
        if (raw == null) return null;
        using var doc = JsonDocument.Parse(raw);
        if (!doc.RootElement.TryGetProperty("data", out var data) || data.ValueKind != JsonValueKind.Object) return null;
        return new ProviderSubscriptionDetails
        {
            Id = GetString(data, "id") ?? providerSubscriptionId,
            Status = (GetString(data, "status") ?? string.Empty).ToUpperInvariant(),
            AmountInCents = GetInt(data, "amount"),
            CheckoutId = GetString(data, "checkoutId"),
            CustomerId = GetString(data, "customerId"),
            DevMode = data.TryGetProperty("devMode", out var dm) && dm.ValueKind is JsonValueKind.True or JsonValueKind.False ? dm.GetBoolean() : null,
            RawPayload = raw
        };
    }

    public async Task<ProviderCheckoutDetails?> GetSubscriptionCheckoutAsync(string checkoutId, CancellationToken cancellationToken = default)
    {
        var raw = await SendAsync(HttpMethod.Get, $"subscriptions/checkouts/get?id={Uri.EscapeDataString(checkoutId)}", null, cancellationToken, allowNotFound: true);
        if (raw == null) return null;
        using var doc = JsonDocument.Parse(raw);
        if (!doc.RootElement.TryGetProperty("data", out var data) || data.ValueKind != JsonValueKind.Object) return null;
        var productIds = new List<string>();
        if (data.TryGetProperty("items", out var items) && items.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in items.EnumerateArray())
            {
                var id = GetString(item, "id");
                if (!string.IsNullOrWhiteSpace(id)) productIds.Add(id);
            }
        }
        return new ProviderCheckoutDetails
        {
            Id = GetString(data, "id") ?? checkoutId,
            Status = (GetString(data, "status") ?? string.Empty).ToUpperInvariant(),
            AmountInCents = GetInt(data, "amount"),
            PaidAmountInCents = GetInt(data, "paidAmount"),
            ProductIds = productIds,
            Url = GetString(data, "url"),
            RawPayload = raw
        };
    }

    public async Task CancelSubscriptionAsync(string providerSubscriptionId, CancellationToken cancellationToken = default)
        => await SendAsync(HttpMethod.Post, "subscriptions/cancel", new { id = providerSubscriptionId }, cancellationToken);

    public async Task ChangeSubscriptionPlanAsync(ChangeProviderSubscriptionPlanRequest request, CancellationToken cancellationToken = default)
        => await SendAsync(HttpMethod.Post, "subscriptions/change-plan", new { id = request.ProviderSubscriptionId, productId = request.ProductId, quantity = request.Quantity }, cancellationToken);

    private async Task<string> CreateCustomerAsync(CreateProviderSubscriptionRequest request, CancellationToken cancellationToken)
    {
        var taxId = string.IsNullOrWhiteSpace(request.TaxId) ? null : new string(request.TaxId.Where(char.IsDigit).ToArray());
        var raw = await SendAsync(HttpMethod.Post, "customers/create", new
        {
            name = request.PayerName ?? request.PayerEmail,
            email = request.PayerEmail,
            cellphone = string.IsNullOrWhiteSpace(request.Phone) ? null : request.Phone,
            taxId = string.IsNullOrWhiteSpace(taxId) ? null : taxId
        }, cancellationToken);
        using var doc = JsonDocument.Parse(raw);
        return doc.RootElement.GetProperty("data").GetProperty("id").GetString()
            ?? throw new InvalidOperationException("AbacatePay não retornou customerId.");
    }

    private async Task<string?> SendAsync(HttpMethod method, string path, object? payload, CancellationToken cancellationToken, bool allowNotFound = false)
    {
        EnsureApiKey();
        using var req = new HttpRequestMessage(method, path);
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _options.ApiKey);
        if (payload != null)
        {
            req.Content = new StringContent(
                JsonSerializer.Serialize(payload, new JsonSerializerOptions { DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull }),
                Encoding.UTF8,
                "application/json");
        }

        using var res = await _httpClient.SendAsync(req, cancellationToken);
        var raw = await res.Content.ReadAsStringAsync(cancellationToken);
        if (res.IsSuccessStatusCode) return raw;

        // A AbacatePay responde 400 para "não encontrado" (regra de negócio).
        if (allowNotFound && (int)res.StatusCode is 400 or 404)
        {
            _logger.LogWarning("AbacatePay {Path} retornou {StatusCode} (recurso não encontrado).", StripQuery(path), (int)res.StatusCode);
            return null;
        }

        // Nunca registrar o corpo (pode conter dados pessoais).
        _logger.LogError("AbacatePay call failed {Path} {StatusCode}", StripQuery(path), (int)res.StatusCode);
        throw new InvalidOperationException($"Falha na AbacatePay em {StripQuery(path)}. HTTP {(int)res.StatusCode}.");
    }

    private static string StripQuery(string path) => path.Split('?')[0];

    private void EnsureApiKey()
    {
        if (string.IsNullOrWhiteSpace(_options.ApiKey))
            throw new InvalidOperationException("AbacatePay:ApiKey não configurada.");
    }

    private static string? GetString(JsonElement element, string name)
        => element.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private static int? GetInt(JsonElement element, string name)
    {
        if (!element.TryGetProperty(name, out var v)) return null;
        if (v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var i)) return i;
        if (v.ValueKind == JsonValueKind.String && int.TryParse(v.GetString(), out var s)) return s;
        return null;
    }
}
