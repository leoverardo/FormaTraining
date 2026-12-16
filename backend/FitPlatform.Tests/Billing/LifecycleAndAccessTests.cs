using System.Reflection;
using System.Security.Claims;
using FitPlatform.Api.Authorization;
using FitPlatform.Api.Controllers;
using FitPlatform.Application.Common;
using FitPlatform.Application.DTOs.Subscription;
using FitPlatform.Application.Interfaces;
using FitPlatform.Domain.Constants;
using FitPlatform.Domain.Entities;
using FitPlatform.Domain.Enums;
using FitPlatform.Infrastructure.Billing;
using FitPlatform.Infrastructure.Services;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Abstractions;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace FitPlatform.Tests.Billing;

public class LifecycleAndAccessTests
{
    private static async Task<TrainerSubscription> ReloadAsync(BillingTestHarness h, Guid id)
    {
        await using var db = h.NewContext();
        return await db.TrainerSubscriptions.AsNoTracking().SingleAsync(s => s.Id == id);
    }

    private static async Task<Student> AddStudentAsync(BillingTestHarness h, Trainer trainer, StudentStatus status = StudentStatus.Active, string? email = null)
    {
        var user = new User { Name = "Aluno", Email = email ?? $"{Guid.NewGuid():N}@aluno.test", PasswordHash = "x", Role = UserRole.Student, IsActive = true };
        var student = new Student { UserId = user.Id, User = user, TrainerId = trainer.Id, Status = status };
        h.Db.Users.Add(user);
        h.Db.Students.Add(student);
        await h.Db.SaveChangesAsync();
        return student;
    }

    private static async Task<bool> StudentAllowedAsync(BillingTestHarness h, Guid studentId)
    {
        await using var db = h.NewContext();
        var service = new StudentAreaService(db, null!, null!, null!);
        var result = await service.GetAccessStatusAsync(studentId);
        return (bool)result.Data!.GetType().GetProperty("Allowed")!.GetValue(result.Data)!;
    }

    // ---------- Carência (A4) ----------

    [Fact]
    public async Task Grace_ActiveToPastDueToExpired_AndStudentsBlockedOnlyAfterGrace()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var trainer = await h.CreateTrainerAsync();
        var student = await AddStudentAsync(h, trainer);
        var sub = await h.AddActiveSubscriptionAsync(trainer, PlanCodes.Pro, endDate: h.Clock.UtcNow.AddDays(-1));

        var first = await h.Lifecycle(h.NewContext()).RunAsync();
        Assert.Equal(1, first.PastDue);
        var pastDue = await ReloadAsync(h, sub.Id);
        Assert.Equal(TrainerSubscriptionStatus.PastDue, pastDue.Status);
        Assert.True(SubscriptionRules.HasAccess(pastDue, h.Clock.UtcNow, 5));
        Assert.True(await StudentAllowedAsync(h, student.Id));
        Assert.Contains(h.Email.Sent, e => e.StartsWith("PaymentPending:"));

        // Idempotente: rodar de novo não muda nada nem reenvia e-mail.
        var again = await h.Lifecycle(h.NewContext()).RunAsync();
        Assert.Equal(new LifecycleRunResult(0, 0, 0, 0), again);
        Assert.Single(h.Email.Sent, e => e.StartsWith("PaymentPending:"));

        // Passam os 5 dias de carência.
        await using (var db = h.NewContext())
        {
            var s = await db.TrainerSubscriptions.SingleAsync(x => x.Id == sub.Id);
            s.EndDate = h.Clock.UtcNow.AddDays(-6);
            await db.SaveChangesAsync();
        }
        var second = await h.Lifecycle(h.NewContext()).RunAsync();
        Assert.Equal(1, second.Expired);
        Assert.Equal(TrainerSubscriptionStatus.Expired, (await ReloadAsync(h, sub.Id)).Status);
        Assert.False(await StudentAllowedAsync(h, student.Id));
        Assert.Contains(h.Email.Sent, e => e.StartsWith("SubscriptionExpired:"));
    }

    [Fact]
    public async Task Grace_PaymentDuringPastDue_ReturnsToActive()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var trainer = await h.CreateTrainerAsync();
        var sub = await h.AddActiveSubscriptionAsync(trainer, PlanCodes.Pro, endDate: h.Clock.UtcNow.AddDays(-2));
        await h.Lifecycle(h.NewContext()).RunAsync();

        await h.Webhooks(h.NewContext()).HandleAsync(BillingTestHarness.SubscriptionEvent("evt_pay", "subscription.renewed", sub.AbacatePaySubscriptionId!, h.Clock.UtcNow));

        var after = await ReloadAsync(h, sub.Id);
        Assert.Equal(TrainerSubscriptionStatus.Active, after.Status);
        Assert.True(after.EndDate > h.Clock.UtcNow.AddDays(25));
    }

    // ---------- Cancelamento no fim do período (A3) ----------

    [Fact]
    public async Task Cancel_KeepsAccessUntilEndDate_ThenJobCancels()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var trainer = await h.CreateTrainerAsync();
        var sub = await h.AddActiveSubscriptionAsync(trainer, PlanCodes.Pro, endDate: h.Clock.UtcNow.AddDays(10));

        var result = await h.Management().CancelAtPeriodEndAsync(trainer.Id);

        Assert.True(result.Success, result.Message);
        Assert.Equal(sub.AbacatePaySubscriptionId, Assert.Single(h.Provider.CancelCalls));
        var cancelled = await ReloadAsync(h, sub.Id);
        Assert.True(cancelled.CancelAtPeriodEnd);
        Assert.Equal(TrainerSubscriptionStatus.Active, cancelled.Status);
        Assert.Equal(sub.EndDate, cancelled.EndDate);
        Assert.True(SubscriptionRules.HasAccess(cancelled, h.Clock.UtcNow, 5));
        Assert.Contains(h.Email.Sent, e => e.StartsWith("CancellationScheduled:"));

        var current = await h.Management(h.NewContext()).GetCurrentAsync(trainer.Id);
        Assert.True(current.Data!.CancelAtPeriodEnd);
        Assert.True(current.Data.CanUndoCancel);

        // Chega o EndDate: sem carência para quem cancelou.
        h.Clock.Advance(TimeSpan.FromDays(10).Add(TimeSpan.FromMinutes(1)));
        var run = await h.Lifecycle(h.NewContext()).RunAsync();
        Assert.Equal(1, run.Canceled);
        var ended = await ReloadAsync(h, sub.Id);
        Assert.Equal(TrainerSubscriptionStatus.Canceled, ended.Status);
        Assert.False(SubscriptionRules.HasAccess(ended, h.Clock.UtcNow, 5));
    }

    [Fact]
    public async Task UndoCancel_ChargesNowAndAddsRemainingPeriod()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var trainer = await h.CreateTrainerAsync();
        var oldEnd = h.Clock.UtcNow.AddDays(12);
        var sub = await h.AddActiveSubscriptionAsync(trainer, PlanCodes.Pro, endDate: oldEnd);
        await h.Management().CancelAtPeriodEndAsync(trainer.Id);

        var undo = await h.Management(h.NewContext()).UndoCancelAsync(trainer.Id);
        Assert.True(undo.Success, undo.Message);
        Assert.False(string.IsNullOrWhiteSpace(undo.Data!.CheckoutUrl));

        TrainerSubscription renewal;
        await using (var db = h.NewContext())
            renewal = await db.TrainerSubscriptions.AsNoTracking().SingleAsync(s => s.Status == TrainerSubscriptionStatus.Pending);
        Assert.Equal(sub.Id, renewal.ReplacesSubscriptionId);

        var subsId = h.MarkCheckoutPaid(renewal);
        var outcome = await h.Webhooks(h.NewContext()).HandleAsync(BillingTestHarness.CompletedEvent("evt_undo", renewal, subsId, h.Clock.UtcNow));
        Assert.Equal(WebhookOutcomeKind.Ok, outcome.Kind);

        var activated = await ReloadAsync(h, renewal.Id);
        Assert.Equal(TrainerSubscriptionStatus.Active, activated.Status);
        Assert.Equal(SubscriptionRules.AddCycle(oldEnd, BillingFrequency.Monthly), activated.EndDate);
        Assert.Equal(TrainerSubscriptionStatus.Canceled, (await ReloadAsync(h, sub.Id)).Status);
    }

    [Fact]
    public async Task UndoCancel_WithoutScheduledCancel_Fails()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var trainer = await h.CreateTrainerAsync();
        await h.AddActiveSubscriptionAsync(trainer, PlanCodes.Pro);
        Assert.False((await h.Management().UndoCancelAsync(trainer.Id)).Success);
    }

    // ---------- Troca de plano na renovação ----------

    [Fact]
    public async Task SchedulePlanChange_SameCycle_CallsChangePlanAndAppliesOnRenewal()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var trainer = await h.CreateTrainerAsync();
        var sub = await h.AddActiveSubscriptionAsync(trainer, PlanCodes.Essencial);
        var (pro, proOption) = await h.GetOptionAsync(PlanCodes.Pro, BillingFrequency.Monthly);

        var scheduled = await h.Management().SchedulePlanChangeAsync(trainer.Id, new SchedulePlanChangeRequest { PlatformPlanId = pro.Id });
        Assert.True(scheduled.Success, scheduled.Message);
        Assert.Equal("Pro", scheduled.Data!.ScheduledPlanName);
        Assert.Equal(proOption.ProviderProductId, Assert.Single(h.Provider.ChangePlanCalls).ProductId);

        // Renovação já cobrada no novo valor.
        h.Provider.Subscriptions[sub.AbacatePaySubscriptionId!].AmountInCents = 5990;
        await h.Webhooks(h.NewContext()).HandleAsync(BillingTestHarness.SubscriptionEvent("evt_up", "subscription.renewed", sub.AbacatePaySubscriptionId!, h.Clock.UtcNow));

        var after = await ReloadAsync(h, sub.Id);
        Assert.Equal(pro.Id, after.PlatformPlanId);
        Assert.Equal(5990, after.ContractedPriceInCents);
        Assert.Equal(proOption.ProviderProductId, after.ProviderProductId);
        Assert.Null(after.ScheduledPlanBillingOptionId);
    }

    // ---------- Feature gate e limite de alunos ----------

    private sealed class FakeCurrentUser(string role, Guid? trainerId = null, Guid? studentId = null) : ICurrentUserService
    {
        public Guid UserId { get; } = Guid.NewGuid();
        public string Role { get; } = role;
        public Guid? TrainerId { get; } = trainerId;
        public Guid? StudentId { get; } = studentId;
        public Guid? StudentProfileId => null;
    }

    private static async Task<IActionResult?> RunFilterAsync(BillingTestHarness h, string feature, ICurrentUserService user)
    {
        var http = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Role, user.Role)], "test")) };
        var context = new AuthorizationFilterContext(new ActionContext(http, new RouteData(), new ActionDescriptor()), new List<IFilterMetadata>());
        var filter = new PlanFeatureFilter(feature, user, h.Features(), h.Db);
        await filter.OnAuthorizationAsync(context);
        return context.Result;
    }

    [Theory]
    [InlineData(PlanFeatureCodes.PublicPage)]
    [InlineData(PlanFeatureCodes.ExploreListing)]
    [InlineData(PlanFeatureCodes.Leads)]
    [InlineData(PlanFeatureCodes.Chat)]
    [InlineData(PlanFeatureCodes.Schedule)]
    [InlineData(PlanFeatureCodes.Gamification)]
    [InlineData(PlanFeatureCodes.PostsFeed)]
    public async Task FeatureGate_EssencialBlocked_ProFounderOwnerAllowed(string feature)
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var essencial = await h.CreateTrainerAsync("e@test.com");
        var pro = await h.CreateTrainerAsync("p@test.com");
        var founder = await h.CreateTrainerAsync("f@test.com");
        await h.AddActiveSubscriptionAsync(essencial, PlanCodes.Essencial);
        await h.AddActiveSubscriptionAsync(pro, PlanCodes.Pro);
        await h.AddActiveSubscriptionAsync(founder, PlanCodes.ProFundador);
        var essencialStudent = await AddStudentAsync(h, essencial);

        var blocked = Assert.IsType<ObjectResult>(await RunFilterAsync(h, feature, new FakeCurrentUser("Trainer", essencial.Id)));
        Assert.Equal(403, blocked.StatusCode);
        var body = Assert.IsType<ApiResponse>(blocked.Value);
        Assert.Contains(RequirePlanFeatureAttribute.ErrorCode, body.Errors!);

        var studentBlocked = Assert.IsType<ObjectResult>(await RunFilterAsync(h, feature, new FakeCurrentUser("Student", studentId: essencialStudent.Id)));
        Assert.Equal(403, studentBlocked.StatusCode);

        Assert.Null(await RunFilterAsync(h, feature, new FakeCurrentUser("Trainer", pro.Id)));
        Assert.Null(await RunFilterAsync(h, feature, new FakeCurrentUser("Trainer", founder.Id)));
        Assert.Null(await RunFilterAsync(h, feature, new FakeCurrentUser("Owner")));
    }

    [Theory]
    [InlineData(PlanFeatureCodes.Students)]
    [InlineData(PlanFeatureCodes.Workouts)]
    [InlineData(PlanFeatureCodes.Progress)]
    public async Task FeatureGate_EssencialHasCoreFeatures(string feature)
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var essencial = await h.CreateTrainerAsync();
        await h.AddActiveSubscriptionAsync(essencial, PlanCodes.Essencial);
        Assert.Null(await RunFilterAsync(h, feature, new FakeCurrentUser("Trainer", essencial.Id)));
    }

    [Fact]
    public async Task FeatureGate_ControllersAreDecorated()
    {
        static IEnumerable<string> Features(Type t) =>
            t.GetCustomAttributes<RequirePlanFeatureAttribute>(true)
             .Concat(t.GetMethods().SelectMany(m => m.GetCustomAttributes<RequirePlanFeatureAttribute>(true)))
             .Select(a => a.FeatureCode);

        Assert.Contains(PlanFeatureCodes.Chat, Features(typeof(ChatController)));
        Assert.Contains(PlanFeatureCodes.PublicPage, Features(typeof(TrainerPublicPageController)));
        Assert.Contains(PlanFeatureCodes.Leads, Features(typeof(TrainerPublicPageController)));
        Assert.Contains(PlanFeatureCodes.Schedule, Features(typeof(TrainerAppointmentsController)));
        Assert.Contains(PlanFeatureCodes.Gamification, Features(typeof(TrainerGamificationController)));
        Assert.Contains(PlanFeatureCodes.PostsFeed, Features(typeof(PostsController)));
        await Task.CompletedTask;
    }

    [Fact]
    public async Task StudentLimit_Essencial15_ProUnlimited()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var trainer = await h.CreateTrainerAsync();
        var sub = await h.AddActiveSubscriptionAsync(trainer, PlanCodes.Essencial);
        for (var i = 0; i < 15; i++) await AddStudentAsync(h, trainer);
        var extra = await AddStudentAsync(h, trainer, StudentStatus.Inactive);

        var blocked = await new StudentService(h.Db, null!).ActivateAsync(extra.Id, trainer.Id);
        Assert.False(blocked.Success);
        Assert.Contains("STUDENT_LIMIT_REACHED", blocked.Errors!);

        // Upgrade para o Pro libera; downgrade nunca apaga alunos.
        var (pro, proOption) = await h.GetOptionAsync(PlanCodes.Pro, BillingFrequency.Monthly);
        sub.PlatformPlanId = pro.Id;
        sub.PlanBillingOptionId = proOption.Id;
        await h.Db.SaveChangesAsync();
        h.Db.ChangeTracker.Clear();

        var allowed = await new StudentService(h.Db, null!).ActivateAsync(extra.Id, trainer.Id);
        Assert.True(allowed.Success, allowed.Message);
        Assert.Equal(16, await h.Db.Students.CountAsync(s => s.TrainerId == trainer.Id && s.Status == StudentStatus.Active));
    }

    // ---------- BASIC migrado para PRO (decisão 8) ----------

    [Fact]
    public async Task MigratedBasic_KeepsOriginalProductAndPrice_OnRenewal_AndGetsProFeatures()
    {
        await using var h = new BillingTestHarness();
        await h.SeedCatalogAsync();
        var trainer = await h.CreateTrainerAsync();
        var sub = await h.AddActiveSubscriptionAsync(trainer, PlanCodes.Pro);
        // Estado gerado pela migration V23 para uma assinatura BASIC (Starter R$97).
        sub.ProviderProductId = "prod_OLDSTARTER97";
        sub.ContractedPriceInCents = 9700;
        sub.FinalAmountInCents = 9700;
        sub.LegacyPlatformPlanId = Guid.NewGuid();
        sub.EndDate = h.Clock.UtcNow.AddHours(-1);
        await h.Db.SaveChangesAsync();
        h.Provider.Subscriptions[sub.AbacatePaySubscriptionId!].AmountInCents = 9700;

        var outcome = await h.Webhooks(h.NewContext()).HandleAsync(BillingTestHarness.SubscriptionEvent("evt_legacy", "subscription.renewed", sub.AbacatePaySubscriptionId!, h.Clock.UtcNow));

        Assert.Equal(WebhookOutcomeKind.Ok, outcome.Kind);
        var after = await ReloadAsync(h, sub.Id);
        Assert.Equal("prod_OLDSTARTER97", after.ProviderProductId);
        Assert.Equal(9700, after.ContractedPriceInCents);
        Assert.True(after.EndDate > h.Clock.UtcNow.AddDays(25));
        Assert.Empty(h.Provider.ChangePlanCalls);
        Assert.True(await h.Features(h.NewContext()).HasFeatureAsync(trainer.Id, PlanFeatureCodes.PublicPage));

        // Cobrança no preço novo (59,90) não bate com o contrato legado: rejeitada.
        h.Provider.Subscriptions[sub.AbacatePaySubscriptionId!].AmountInCents = 5990;
        var divergent = await h.Webhooks(h.NewContext()).HandleAsync(BillingTestHarness.SubscriptionEvent("evt_legacy2", "subscription.renewed", sub.AbacatePaySubscriptionId!, h.Clock.UtcNow.AddMinutes(1)));
        Assert.Equal("rejected", divergent.Outcome);
    }

    // ---------- Flags: cupons e B2C ----------

    private static async Task<int> RunFlagPipelineAsync(Dictionary<string, string?> config, params object[] metadata)
    {
        var services = new ServiceCollection()
            .AddSingleton<IConfiguration>(new ConfigurationBuilder().AddInMemoryCollection(config).Build())
            .BuildServiceProvider();
        var app = new ApplicationBuilder(services);
        app.UseFeatureFlags();
        app.Run(ctx => { ctx.Response.StatusCode = 200; return Task.CompletedTask; });
        var pipeline = app.Build();
        var ctx = new DefaultHttpContext { RequestServices = services };
        ctx.SetEndpoint(new Endpoint(null, new EndpointMetadataCollection(metadata), "test"));
        await pipeline(ctx);
        return ctx.Response.StatusCode;
    }

    [Theory]
    [InlineData("Billing:CouponsEnabled")]
    [InlineData("ServiceSales:Enabled")]
    public async Task FeatureFlag_Off_Returns404_On_ReturnsEndpoint(string key)
    {
        Assert.Equal(404, await RunFlagPipelineAsync(new() { [key] = "false" }, new FeatureFlagAttribute(key)));
        Assert.Equal(404, await RunFlagPipelineAsync(new(), new FeatureFlagAttribute(key)));
        Assert.Equal(200, await RunFlagPipelineAsync(new() { [key] = "true" }, new FeatureFlagAttribute(key)));
    }

    [Fact]
    public void FeatureFlag_AppliedToCouponAndServiceSalesEndpoints()
    {
        static bool Has(MemberInfo m, string key) => m.GetCustomAttributes<FeatureFlagAttribute>(true).Any(a => a.ConfigKey == key);

        Assert.True(Has(typeof(PaymentsController).GetMethod(nameof(PaymentsController.ValidateCoupon))!, "Billing:CouponsEnabled"));
        Assert.True(Has(typeof(PublicOnboardingController).GetMethod(nameof(PublicOnboardingController.ValidateCoupon))!, "Billing:CouponsEnabled"));
        Assert.True(Has(typeof(TrainerServiceSalesController), "ServiceSales:Enabled"));
        Assert.True(Has(typeof(PublicServiceSalesController), "ServiceSales:Enabled"));
        Assert.True(Has(typeof(StudentServiceSalesController), "ServiceSales:Enabled"));
    }
}
