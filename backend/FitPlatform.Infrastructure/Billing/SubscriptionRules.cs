using System.Linq.Expressions;
using FitPlatform.Domain.Entities;
using FitPlatform.Domain.Enums;

namespace FitPlatform.Infrastructure.Billing;

/// <summary>
/// Regra única de acesso, usada pela policy do trainer, pela área do aluno, pelo Explore,
/// pela página pública e pelos leads. Não depende do job ter rodado: um Active vencido
/// é tratado como PastDue (com acesso) até EndDate + carência.
/// </summary>
public static class SubscriptionRules
{
    /// <summary>Assinatura que dá acesso completo (Active ou PastDue dentro da carência; cancelada só até o EndDate).</summary>
    public static Expression<Func<TrainerSubscription, bool>> HasAccess(DateTime nowUtc, int graceDays)
    {
        var graceCutoff = nowUtc.AddDays(-graceDays);
        return s => (s.Status == TrainerSubscriptionStatus.Active || s.Status == TrainerSubscriptionStatus.PastDue)
                    && s.EndDate >= graceCutoff
                    && (!s.CancelAtPeriodEnd || s.EndDate >= nowUtc);
    }

    public static bool HasAccess(TrainerSubscription s, DateTime nowUtc, int graceDays)
        => (s.Status == TrainerSubscriptionStatus.Active || s.Status == TrainerSubscriptionStatus.PastDue)
           && s.EndDate >= nowUtc.AddDays(-graceDays)
           && (!s.CancelAtPeriodEnd || s.EndDate >= nowUtc);

    /// <summary>Status efetivo agora, mesmo que o job diário ainda não tenha gravado a transição.</summary>
    public static TrainerSubscriptionStatus EffectiveStatus(TrainerSubscription s, DateTime nowUtc, int graceDays)
    {
        if (s.Status is TrainerSubscriptionStatus.Active or TrainerSubscriptionStatus.PastDue)
        {
            if (s.CancelAtPeriodEnd && s.EndDate < nowUtc) return TrainerSubscriptionStatus.Canceled;
            if (s.EndDate >= nowUtc) return s.Status == TrainerSubscriptionStatus.PastDue ? TrainerSubscriptionStatus.Active : s.Status;
            return s.EndDate >= nowUtc.AddDays(-graceDays) ? TrainerSubscriptionStatus.PastDue : TrainerSubscriptionStatus.Expired;
        }
        return s.Status;
    }

    public static DateTime GraceEndsAt(TrainerSubscription s, int graceDays) => s.EndDate.AddDays(graceDays);

    public static int CycleMonths(BillingFrequency cycle) => cycle switch
    {
        BillingFrequency.Quarterly => 3,
        BillingFrequency.Semiannual => 6,
        BillingFrequency.Yearly => 12,
        _ => 1
    };

    public static DateTime AddCycle(DateTime from, BillingFrequency cycle) => from.AddMonths(CycleMonths(cycle));
}

/// <summary>Tabela de transições permitidas da assinatura (docs/payments-state-machine.md).</summary>
public static class SubscriptionStateMachine
{
    private static readonly Dictionary<TrainerSubscriptionStatus, TrainerSubscriptionStatus[]> Allowed = new()
    {
        [TrainerSubscriptionStatus.Pending] = [TrainerSubscriptionStatus.Active, TrainerSubscriptionStatus.Abandoned, TrainerSubscriptionStatus.Canceled],
        // Pagamento atrasado de um checkout abandonado, confirmado na API: o dinheiro entrou, então ativa.
        [TrainerSubscriptionStatus.Abandoned] = [TrainerSubscriptionStatus.Active, TrainerSubscriptionStatus.Canceled],
        [TrainerSubscriptionStatus.Active] = [TrainerSubscriptionStatus.Active, TrainerSubscriptionStatus.PastDue, TrainerSubscriptionStatus.Expired, TrainerSubscriptionStatus.Canceled],
        [TrainerSubscriptionStatus.PastDue] = [TrainerSubscriptionStatus.Active, TrainerSubscriptionStatus.Expired, TrainerSubscriptionStatus.Canceled],
        // Retentativa paga depois da carência (subscription.renewed confirmado na API).
        [TrainerSubscriptionStatus.Expired] = [TrainerSubscriptionStatus.Active],
        // Terminal: só uma nova assinatura reativa.
        [TrainerSubscriptionStatus.Canceled] = []
    };

    public static bool CanTransition(TrainerSubscriptionStatus from, TrainerSubscriptionStatus to)
        => Allowed.TryGetValue(from, out var targets) && targets.Contains(to);

    /// <summary>Aplica a transição se permitida. Retorna false (sem alterar nada) caso contrário.</summary>
    public static bool TryTransition(TrainerSubscription subscription, TrainerSubscriptionStatus to, DateTime nowUtc)
    {
        if (!CanTransition(subscription.Status, to)) return false;
        subscription.Status = to;
        subscription.UpdatedAt = nowUtc;
        switch (to)
        {
            case TrainerSubscriptionStatus.Active:
                subscription.PastDueSince = null;
                subscription.ExpiredAt = null;
                subscription.AbandonedAt = null;
                break;
            case TrainerSubscriptionStatus.PastDue:
                subscription.PastDueSince ??= nowUtc;
                break;
            case TrainerSubscriptionStatus.Expired:
                subscription.ExpiredAt = nowUtc;
                break;
            case TrainerSubscriptionStatus.Canceled:
                subscription.CanceledAt ??= nowUtc;
                break;
            case TrainerSubscriptionStatus.Abandoned:
                subscription.AbandonedAt = nowUtc;
                break;
        }
        return true;
    }

    public static IReadOnlyDictionary<TrainerSubscriptionStatus, TrainerSubscriptionStatus[]> Table => Allowed;
}
