using FitPlatform.Domain.Enums;

namespace FitPlatform.Infrastructure.Billing;

/// <summary>Preço por ciclo: mensal 0%, trimestral 10%, semestral 15%, anual 20%. Arredondamento AwayFromZero em centavos.</summary>
public static class PricingCalculator
{
    public sealed record CyclePrice(BillingFrequency Cycle, int Months, decimal DiscountPercent, int BaseAmountInCents, int DiscountAmountInCents, int FinalAmountInCents);

    public static decimal CycleDiscountPercent(BillingFrequency cycle) => cycle switch
    {
        BillingFrequency.Quarterly => 10m,
        BillingFrequency.Semiannual => 15m,
        BillingFrequency.Yearly => 20m,
        _ => 0m
    };

    public static CyclePrice Calculate(decimal monthlyPrice, BillingFrequency cycle)
    {
        var months = SubscriptionRules.CycleMonths(cycle);
        var discountPercent = CycleDiscountPercent(cycle);
        var baseAmount = (int)Math.Round(monthlyPrice * 100m * months, MidpointRounding.AwayFromZero);
        var discount = (int)Math.Round(baseAmount * (discountPercent / 100m), MidpointRounding.AwayFromZero);
        return new CyclePrice(cycle, months, discountPercent, baseAmount, discount, Math.Max(0, baseAmount - discount));
    }

    /// <summary>Desconto de cupom sobre o subtotal do ciclo, nunca gerando valor negativo.</summary>
    public static int ApplyCoupon(int subtotalInCents, DiscountType type, decimal value)
    {
        var discount = type == DiscountType.Percentage
            ? (int)Math.Round(subtotalInCents * (value / 100m), MidpointRounding.AwayFromZero)
            : (int)Math.Round(value, MidpointRounding.AwayFromZero);
        return Math.Max(0, Math.Min(discount, subtotalInCents));
    }
}
