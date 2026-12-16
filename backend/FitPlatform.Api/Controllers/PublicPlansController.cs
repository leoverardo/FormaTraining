using FitPlatform.Application.Common;
using FitPlatform.Application.DTOs.Plans;
using FitPlatform.Infrastructure.Billing;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace FitPlatform.Api.Controllers;

/// <summary>Catálogo público usado pela landing, pelo onboarding e pela rota /fundador.</summary>
[ApiController]
[Route("api/public")]
[AllowAnonymous]
[EnableRateLimiting("ExplorePublicSearch")]
public class PublicPlansController : ControllerBase
{
    private readonly PlanCatalogService _catalog;

    public PublicPlansController(PlanCatalogService catalog) => _catalog = catalog;

    [HttpGet("plans")]
    public async Task<IActionResult> GetPlans(CancellationToken cancellationToken)
        => Ok(ApiResponse<List<PublicPlanResponse>>.Ok(await _catalog.GetPublicPlansAsync(cancellationToken)));

    [HttpGet("plans/founder")]
    public async Task<IActionResult> GetFounder(CancellationToken cancellationToken)
        => Ok(ApiResponse<FounderOfferResponse>.Ok(await _catalog.GetFounderOfferAsync(cancellationToken)));

    [HttpGet("billing-config")]
    public IActionResult GetBillingConfig() => Ok(ApiResponse<BillingConfigResponse>.Ok(_catalog.GetBillingConfig()));
}

[ApiController]
[Route("api/owner/billing-options")]
[Authorize(Roles = "Owner")]
public class OwnerBillingOptionsController : ControllerBase
{
    private readonly PlanCatalogService _catalog;

    public OwnerBillingOptionsController(PlanCatalogService catalog) => _catalog = catalog;

    [HttpGet]
    public async Task<IActionResult> List(CancellationToken cancellationToken)
        => Ok(ApiResponse<List<BillingOptionAdminResponse>>.Ok(await _catalog.ListBillingOptionsAsync(cancellationToken)));

    /// <summary>Opcional: a forma principal é AbacatePay:Products:{CODE}:{CICLO} na configuração.</summary>
    [HttpPut("{id:guid}/product")]
    public async Task<IActionResult> SetProduct(Guid id, [FromBody] SetProviderProductRequest request, CancellationToken cancellationToken)
    {
        var result = await _catalog.SetProviderProductAsync(id, request, cancellationToken);
        return result.Success ? Ok(result) : BadRequest(result);
    }
}
