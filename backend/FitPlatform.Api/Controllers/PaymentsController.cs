using System.Text;
using FitPlatform.Api.Authorization;
using FitPlatform.Application.Common;
using FitPlatform.Application.DTOs.Subscription;
using FitPlatform.Application.Interfaces;
using FitPlatform.Infrastructure.Billing;
using FitPlatform.Infrastructure.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace FitPlatform.Api.Controllers;

[ApiController]
[Route("api/payments")]
public class PaymentsController : ControllerBase
{
    private readonly PaymentService _service;
    private readonly ICurrentUserService _currentUser;

    public PaymentsController(PaymentService service, ICurrentUserService currentUser)
    {
        _service = service;
        _currentUser = currentUser;
    }

    [HttpPost("subscriptions/checkout")]
    [Authorize(Roles = "Trainer")]
    [EnableRateLimiting("Checkout")]
    public async Task<IActionResult> CreateSubscription([FromBody] CreateSubscriptionRequest request, CancellationToken cancellationToken)
    {
        if (!_currentUser.TrainerId.HasValue) return Forbid();
        var result = await _service.CreateSubscriptionAsync(_currentUser.TrainerId.Value, request, cancellationToken);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("plans/{planId:guid}/billing-options")]
    [Authorize]
    public async Task<IActionResult> GetBillingOptions(Guid planId, CancellationToken cancellationToken)
    {
        var result = await _service.GetBillingOptionsAsync(planId, cancellationToken);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("subscriptions/validate-coupon")]
    [Authorize(Roles = "Trainer")]
    [FeatureFlag("Billing:CouponsEnabled")]
    [EnableRateLimiting("Checkout")]
    public async Task<IActionResult> ValidateCoupon([FromBody] ValidateCouponRequest request, CancellationToken cancellationToken)
    {
        var trainerId = _currentUser.TrainerId ?? Guid.Empty;
        var result = await _service.ValidateCouponAsync(trainerId, request, cancellationToken);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    /// <summary>Webhook da AbacatePay: segredo + HMAC; depois confirmação na API antes de qualquer mudança.</summary>
    [HttpPost("webhooks/abacatepay")]
    [AllowAnonymous]
    [EnableRateLimiting("Webhook")]
    public async Task<IActionResult> Webhook(
        [FromServices] IPaymentWebhookValidator webhookValidator,
        [FromServices] AbacatePayWebhookService webhookService,
        [FromServices] ILogger<PaymentsController> logger,
        CancellationToken cancellationToken)
    {
        using var reader = new StreamReader(Request.Body, Encoding.UTF8);
        var raw = await reader.ReadToEndAsync(cancellationToken);

        var validation = webhookValidator.Validate(Request, raw);
        if (validation != WebhookValidationResult.Valid)
        {
            logger.LogWarning("Webhook AbacatePay rejeitado: {Reason}. IP={Ip}", validation, HttpContext.Connection.RemoteIpAddress);
            return Unauthorized(ApiResponse.Fail("Webhook não autorizado."));
        }

        var outcome = await webhookService.HandleAsync(raw, cancellationToken);
        return outcome.Kind switch
        {
            WebhookOutcomeKind.BadRequest => BadRequest(ApiResponse.Fail(outcome.Message)),
            WebhookOutcomeKind.RetryLater => StatusCode(StatusCodes.Status503ServiceUnavailable, ApiResponse.Fail(outcome.Message)),
            _ => Ok(ApiResponse.Ok(outcome.Message))
        };
    }
}
