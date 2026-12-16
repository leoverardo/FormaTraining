namespace FitPlatform.Domain.Enums;

public enum TrainerSubscriptionStatus
{
    Active = 1,
    Pending = 2,
    Expired = 3,
    Canceled = 4,
    /// <summary>Período vencido e não pago, ainda dentro da carência. O trainer mantém acesso completo.</summary>
    PastDue = 5,
    /// <summary>Checkout pendente abandonado (mais de 24h sem pagamento).</summary>
    Abandoned = 6
}
