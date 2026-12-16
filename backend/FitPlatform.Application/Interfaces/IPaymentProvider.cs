using FitPlatform.Application.DTOs.Payment;

namespace FitPlatform.Application.Interfaces;

/// <summary>
/// Gateway de assinaturas (AbacatePay v2). Toda mudança de estado vinda de webhook é confirmada
/// por GetSubscriptionAsync/GetSubscriptionCheckoutAsync antes de ser aplicada.
/// </summary>
public interface IPaymentProvider
{
    Task<ProviderSubscriptionCreated> CreateSubscriptionAsync(CreateProviderSubscriptionRequest request, CancellationToken cancellationToken = default);
    Task<ProviderProduct?> GetProductAsync(string productId, CancellationToken cancellationToken = default);
    Task<ProviderSubscriptionDetails?> GetSubscriptionAsync(string providerSubscriptionId, CancellationToken cancellationToken = default);
    Task<ProviderCheckoutDetails?> GetSubscriptionCheckoutAsync(string checkoutId, CancellationToken cancellationToken = default);
    Task CancelSubscriptionAsync(string providerSubscriptionId, CancellationToken cancellationToken = default);
    Task ChangeSubscriptionPlanAsync(ChangeProviderSubscriptionPlanRequest request, CancellationToken cancellationToken = default);
}
