using FitPlatform.Application.DTOs.Subscription;
using FitPlatform.Domain.Constants;
using FitPlatform.Domain.Enums;
using FitPlatform.Infrastructure.Billing;
using FitPlatform.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;

namespace FitPlatform.Tests.Billing;

public class CheckoutAndPricingTests
{
    public static IEnumerable<object[]> ExpectedPrices =>
    [
        [PlanCodes.Essencial, BillingFrequency.Monthly, 2990],
        [PlanCodes.Essencial, BillingFrequency.Quarterly, 8073],
        [PlanCodes.Essencial, BillingFrequency.Semiannual, 15249],
        [PlanCodes.Essencial, BillingFrequency.Yearly, 28704],
        [PlanCodes.Pro, BillingFrequency.Monthly, 5990],
        [PlanCodes.Pro, BillingFrequency.Quarterly, 16173],
        [PlanCodes.Pro, BillingFrequency.Semiannual, 30549],
        [PlanCodes.Pro, BillingFrequency.Yearly, 57504],
        [PlanCodes.ProFundador, BillingFrequency.Monthly, 2990],
    ];

    [Theory]
    [MemberData(nameof(ExpectedPrices))]
    public async Task Catalog_PricePerCycle_MatchesSpecAndFormula(string planCode, BillingFrequency cycle, int expectedCents)
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var (plan, option) = await h.GetOptionAsync(planCode, cycle);

        Assert.Equal(expectedCents, option.FinalPriceInCents);
        Assert.Equal(expectedCents, PricingCalculator.Calculate(plan.MonthlyPrice, cycle).FinalAmountInCents);
        var price = await h.Db.PlatformPlanPrices.SingleAsync(p => p.PlatformPlanId == plan.Id && p.BillingCycle == cycle);
        Assert.Equal(expectedCents / 100m, price.Price);
    }

    [Fact]
    public async Task Founder_HasOnlyMonthly_AndIsNotPublic()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var founder = await h.Db.PlatformPlans.SingleAsync(p => p.Code == PlanCodes.ProFundador);
        Assert.False(founder.IsPublic);
        Assert.True(founder.IsAvailableForPurchase);
        Assert.Single(await h.Db.PlanBillingOptions.Where(o => o.PlatformPlanId == founder.Id).ToListAsync());

        var publicPlans = await h.PlanCatalog().GetPublicPlansAsync();
        Assert.Equal([PlanCodes.Essencial, PlanCodes.Pro], publicPlans.Select(p => p.Code).ToArray());
        Assert.True(publicPlans.Single(p => p.Code == PlanCodes.Pro).IsRecommended);
    }

    [Fact]
    public async Task Checkout_CreatesPendingWithContractSnapshot()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var trainer = await h.CreateTrainerAsync();
        var (plan, option) = await h.GetOptionAsync(PlanCodes.Pro, BillingFrequency.Quarterly);

        var result = await h.Payments().CreateSubscriptionAsync(trainer.Id, new CreateSubscriptionRequest { PlatformPlanId = plan.Id, BillingCycle = BillingFrequency.Quarterly });

        Assert.True(result.Success, result.Message);
        Assert.StartsWith("https://pay.test/", result.Data!.CheckoutUrl);
        var sub = await h.Db.TrainerSubscriptions.SingleAsync();
        Assert.Equal(TrainerSubscriptionStatus.Pending, sub.Status);
        Assert.Equal(16173, sub.ContractedPriceInCents);
        Assert.Equal(option.ProviderProductId, sub.ProviderProductId);
        Assert.Equal(option.Id, sub.PlanBillingOptionId);
        var call = Assert.Single(h.Provider.CreateCalls);
        Assert.Equal(16173, call.AmountInCents);
        Assert.Equal(option.ProviderProductId, call.ProductId);
    }

    [Fact]
    public async Task Checkout_RefusesWhenProviderProductPriceDiverges()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var trainer = await h.CreateTrainerAsync();
        var (plan, option) = await h.GetOptionAsync(PlanCodes.Pro, BillingFrequency.Monthly);
        h.Provider.Products[option.ProviderProductId!].PriceInCents = 19700; // produto antigo/errado no painel

        var result = await h.Payments().CreateSubscriptionAsync(trainer.Id, new CreateSubscriptionRequest { PlatformPlanId = plan.Id, BillingCycle = BillingFrequency.Monthly });

        Assert.False(result.Success);
        Assert.Contains(BillingErrorCodes.PlanUnavailable, result.Errors!);
        Assert.Equal("Plano indisponível no momento.", result.Message);
        Assert.Empty(h.Provider.CreateCalls);
    }

    [Fact]
    public async Task Checkout_RefusesWhenProviderCycleDiverges()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var trainer = await h.CreateTrainerAsync();
        var (plan, option) = await h.GetOptionAsync(PlanCodes.Essencial, BillingFrequency.Yearly);
        h.Provider.Products[option.ProviderProductId!].Cycle = "MONTHLY";

        var result = await h.Payments().CreateSubscriptionAsync(trainer.Id, new CreateSubscriptionRequest { PlatformPlanId = plan.Id, BillingCycle = BillingFrequency.Yearly });

        Assert.False(result.Success);
        Assert.Empty(h.Provider.CreateCalls);
    }

    [Fact]
    public async Task OptionWithoutProduct_IsHiddenAndCheckoutUnavailable()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync(withProducts: false);
        var trainer = await h.CreateTrainerAsync();
        var (plan, _) = await h.GetOptionAsync(PlanCodes.Pro, BillingFrequency.Monthly);

        Assert.Empty(await h.PlanCatalog().GetPublicPlansAsync());
        Assert.NotEmpty(await h.Catalog().ListOptionsMissingProductAsync());
        var result = await h.Payments().CreateSubscriptionAsync(trainer.Id, new CreateSubscriptionRequest { PlatformPlanId = plan.Id, BillingCycle = BillingFrequency.Monthly });
        Assert.False(result.Success);
        Assert.Equal("Plano indisponível no momento.", result.Message);
    }

    [Fact]
    public async Task ProductIdFromConfiguration_WinsOverDatabase()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync(withProducts: false);
        h.AbacateOptions.Products["PRO"] = new Dictionary<string, string> { ["Monthly"] = "prod_from_config" };
        h.Provider.Products["prod_from_config"] = new() { Id = "prod_from_config", PriceInCents = 5990, Cycle = "MONTHLY", Status = "ACTIVE" };
        var trainer = await h.CreateTrainerAsync();
        var (plan, _) = await h.GetOptionAsync(PlanCodes.Pro, BillingFrequency.Monthly);

        var result = await h.Payments().CreateSubscriptionAsync(trainer.Id, new CreateSubscriptionRequest { PlatformPlanId = plan.Id, BillingCycle = BillingFrequency.Monthly });

        Assert.True(result.Success, result.Message);
        Assert.Equal("prod_from_config", Assert.Single(h.Provider.CreateCalls).ProductId);
    }

    [Fact]
    public async Task DoubleClick_ReusesPendingCheckout()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var trainer = await h.CreateTrainerAsync();
        var (plan, _) = await h.GetOptionAsync(PlanCodes.Pro, BillingFrequency.Monthly);
        var request = new CreateSubscriptionRequest { PlatformPlanId = plan.Id, BillingCycle = BillingFrequency.Monthly };

        var first = await h.Payments().CreateSubscriptionAsync(trainer.Id, request);
        var second = await h.Payments().CreateSubscriptionAsync(trainer.Id, request);

        Assert.Equal(first.Data!.CheckoutUrl, second.Data!.CheckoutUrl);
        Assert.Single(h.Provider.CreateCalls);
        Assert.Equal(1, await h.Db.TrainerSubscriptions.CountAsync());
    }

    [Fact]
    public async Task PendingOlderThan24h_IsAbandonedAndNewCheckoutCreated()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var trainer = await h.CreateTrainerAsync();
        var (plan, _) = await h.GetOptionAsync(PlanCodes.Pro, BillingFrequency.Monthly);
        var request = new CreateSubscriptionRequest { PlatformPlanId = plan.Id, BillingCycle = BillingFrequency.Monthly };

        var first = await h.Payments().CreateSubscriptionAsync(trainer.Id, request);
        var firstSub = await h.Db.TrainerSubscriptions.SingleAsync();
        firstSub.CreatedAt = h.Clock.UtcNow.AddHours(-25);
        await h.Db.SaveChangesAsync();

        var second = await h.Payments().CreateSubscriptionAsync(trainer.Id, request);

        Assert.NotEqual(first.Data!.CheckoutUrl, second.Data!.CheckoutUrl);
        Assert.Equal(TrainerSubscriptionStatus.Abandoned, (await h.Db.TrainerSubscriptions.FindAsync(firstSub.Id))!.Status);
    }

    [Fact]
    public async Task LifecycleJob_AbandonsPendingOlderThan24h()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var trainer = await h.CreateTrainerAsync();
        var (plan, _) = await h.GetOptionAsync(PlanCodes.Pro, BillingFrequency.Monthly);
        await h.Payments().CreateSubscriptionAsync(trainer.Id, new CreateSubscriptionRequest { PlatformPlanId = plan.Id, BillingCycle = BillingFrequency.Monthly });

        h.Clock.Advance(TimeSpan.FromHours(25));
        var result = await h.Lifecycle().RunAsync();

        Assert.Equal(1, result.Abandoned);
        Assert.Equal(TrainerSubscriptionStatus.Abandoned, (await h.Db.TrainerSubscriptions.SingleAsync()).Status);
    }

    [Fact]
    public async Task DoubleClick_ConcurrentRequests_CreateOnlyOneCheckout()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var trainer = await h.CreateTrainerAsync();
        var (plan, _) = await h.GetOptionAsync(PlanCodes.Pro, BillingFrequency.Monthly);
        h.Provider.CreateDelay = TimeSpan.FromMilliseconds(150);
        var request = new CreateSubscriptionRequest { PlatformPlanId = plan.Id, BillingCycle = BillingFrequency.Monthly };

        var tasks = Enumerable.Range(0, 5).Select(_ => Task.Run(async () =>
        {
            var ctx = h.NewContext();
            return await h.Payments(ctx).CreateSubscriptionAsync(trainer.Id, request);
        })).ToArray();
        var results = await Task.WhenAll(tasks);

        Assert.All(results, r => Assert.True(r.Success, r.Message));
        Assert.Single(results.Select(r => r.Data!.CheckoutUrl).Distinct());
        Assert.Single(h.Provider.CreateCalls);
        await using var check = h.NewContext();
        Assert.Equal(1, await check.TrainerSubscriptions.CountAsync(s => s.Status == TrainerSubscriptionStatus.Pending));
    }

    [Fact]
    public async Task Checkout_RefusedWhenTrainerAlreadyHasAccess()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var trainer = await h.CreateTrainerAsync();
        await h.AddActiveSubscriptionAsync(trainer, PlanCodes.Essencial);
        var (plan, _) = await h.GetOptionAsync(PlanCodes.Pro, BillingFrequency.Monthly);

        var result = await h.Payments().CreateSubscriptionAsync(trainer.Id, new CreateSubscriptionRequest { PlatformPlanId = plan.Id, BillingCycle = BillingFrequency.Monthly });

        Assert.False(result.Success);
        Assert.Contains(BillingErrorCodes.AlreadySubscribed, result.Errors!);
    }

    [Fact]
    public async Task Founder_SlotLimit_IsEnforced()
    {
        await using var h = new BillingTestHarness();
        h.BillingOptions.FounderSlots = 2;
        await h.SeedCatalogAsync();
        var (founder, _) = await h.GetOptionAsync(PlanCodes.ProFundador, BillingFrequency.Monthly);
        var request = new CreateSubscriptionRequest { PlatformPlanId = founder.Id, BillingCycle = BillingFrequency.Monthly };

        var t1 = await h.CreateTrainerAsync("f1@test.com");
        var t2 = await h.CreateTrainerAsync("f2@test.com");
        var t3 = await h.CreateTrainerAsync("f3@test.com");
        await h.AddActiveSubscriptionAsync(t1, PlanCodes.ProFundador);       // vaga 1: ativa
        Assert.True((await h.Payments().CreateSubscriptionAsync(t2.Id, request)).Success); // vaga 2: Pending válido

        var third = await h.Payments().CreateSubscriptionAsync(t3.Id, request);
        Assert.False(third.Success);
        Assert.Contains(BillingErrorCodes.FounderSoldOut, third.Errors!);

        var offer = await h.PlanCatalog().GetFounderOfferAsync();
        Assert.False(offer.Available);
        Assert.Equal(PlanCodes.Pro, offer.Fallback!.Code);

        // Pending expirado libera a vaga.
        h.Clock.Advance(TimeSpan.FromHours(25));
        Assert.True((await h.Payments().CreateSubscriptionAsync(t3.Id, request)).Success);
    }

    [Fact]
    public async Task Coupons_Disabled_ValidationFails()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var (plan, _) = await h.GetOptionAsync(PlanCodes.Pro, BillingFrequency.Monthly);
        var result = await h.Payments().ValidateCouponAsync(Guid.NewGuid(), new ValidateCouponRequest { PlanId = plan.Id, BillingCycle = BillingFrequency.Monthly, CouponCode = "X" });
        Assert.False(result.Success);
        Assert.Contains(BillingErrorCodes.CouponsDisabled, result.Errors!);
    }
}
