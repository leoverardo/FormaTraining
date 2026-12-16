using System.Net;

namespace FitPlatform.Infrastructure.Email;

/// <summary>Templates simples (HTML + texto) dos e-mails transacionais.</summary>
public static class EmailTemplates
{
    private static readonly TimeZoneInfo SaoPaulo = ResolveTz();

    public static string FormatDate(DateTime utc) => TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utc, DateTimeKind.Utc), SaoPaulo).ToString("dd/MM/yyyy");
    public static string FormatMoney(int cents) => $"R$ {cents / 100m:N2}".Replace(",", "#").Replace(".", ",").Replace("#", ".");

    public static (string Subject, string Html, string Text) PasswordSetup(string brand, string name, string plan, string link) => Build(
        $"Defina sua senha e acesse seu painel — {brand}",
        $"Olá, {name}!",
        [$"Seu pagamento foi aprovado. Boas-vindas ao {brand}!", $"Plano contratado: {plan}.", "Para acessar, defina sua senha no link abaixo. O link expira em 24 horas."],
        ("Definir minha senha", link));

    public static (string Subject, string Html, string Text) StudentWelcome(string brand, string name, string trainerBrand, string link) => Build(
        $"Seu acesso aos treinos foi criado — {trainerBrand}",
        $"Olá, {name}!",
        [$"{trainerBrand} criou um acesso para você no {brand}.", "Defina sua senha no link abaixo. O link expira em 7 dias."],
        ("Definir minha senha", link));

    public static (string Subject, string Html, string Text) PasswordReset(string brand, string name, string link) => Build(
        $"Redefinição de senha — {brand}",
        $"Olá, {name}!",
        ["Recebemos um pedido para redefinir sua senha. Se não foi você, ignore este e-mail.", "O link expira em 1 hora."],
        ("Redefinir senha", link));

    public static (string Subject, string Html, string Text) PaymentConfirmed(string brand, string name, string plan, int amountInCents, DateTime paidUntilUtc, string subscriptionUrl) => Build(
        $"Pagamento confirmado — {brand}",
        $"Olá, {name}!",
        [$"Recebemos o pagamento de {FormatMoney(amountInCents)} do plano {plan}.", $"Sua assinatura está ativa até {FormatDate(paidUntilUtc)}."],
        ("Ver minha assinatura", subscriptionUrl));

    public static (string Subject, string Html, string Text) PaymentPending(string brand, string name, string plan, DateTime graceEndsAtUtc, string subscriptionUrl) => Build(
        $"Pagamento pendente — {brand}",
        $"Olá, {name}!",
        [$"Não conseguimos confirmar a renovação do plano {plan}.", $"Seu acesso continua normal até {FormatDate(graceEndsAtUtc)}. Regularize até essa data para não interromper o acesso dos seus alunos."],
        ("Regularizar pagamento", subscriptionUrl));

    public static (string Subject, string Html, string Text) SubscriptionExpired(string brand, string name, string plan, string subscriptionUrl) => Build(
        $"Sua assinatura expirou — {brand}",
        $"Olá, {name}!",
        [$"A assinatura do plano {plan} expirou por falta de pagamento.", "Seus dados estão preservados. Assine novamente para recuperar o acesso completo e liberar seus alunos."],
        ("Reativar assinatura", subscriptionUrl));

    public static (string Subject, string Html, string Text) CancellationScheduled(string brand, string name, string plan, DateTime accessUntilUtc, string subscriptionUrl) => Build(
        $"Cancelamento agendado — {brand}",
        $"Olá, {name}!",
        [$"O cancelamento do plano {plan} foi registrado. Nenhuma nova cobrança será feita.", $"Você mantém o acesso até {FormatDate(accessUntilUtc)}. Mudou de ideia? É possível desfazer antes dessa data."],
        ("Ver minha assinatura", subscriptionUrl));

    private static (string Subject, string Html, string Text) Build(string subject, string greeting, string[] paragraphs, (string Label, string Url) action)
    {
        Func<string?, string> e = s => WebUtility.HtmlEncode(s ?? string.Empty);
        var html = $"""
            <!DOCTYPE html>
            <html lang="pt-BR"><body style="margin:0;padding:24px;background:#f6f6f4;font-family:Arial,Helvetica,sans-serif;color:#1f2933">
              <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px">
                <p style="font-size:16px;margin:0 0 16px">{e(greeting)}</p>
                {string.Join("\n", paragraphs.Select(p => $"<p style=\"font-size:14px;line-height:1.5;margin:0 0 12px\">{e(p)}</p>"))}
                <p style="margin:24px 0"><a href="{e(action.Url)}" style="background:#1f2933;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:999px;font-size:14px;display:inline-block">{e(action.Label)}</a></p>
                <p style="font-size:12px;color:#6b7280;margin:0">Se o botão não funcionar, copie o endereço: {e(action.Url)}</p>
              </div>
            </body></html>
            """;
        var text = $"{greeting}\n\n{string.Join("\n\n", paragraphs)}\n\n{action.Label}: {action.Url}\n";
        return (subject, html, text);
    }

    private static TimeZoneInfo ResolveTz()
    {
        try { return TimeZoneInfo.FindSystemTimeZoneById("America/Sao_Paulo"); }
        catch
        {
            try { return TimeZoneInfo.FindSystemTimeZoneById("E. South America Standard Time"); }
            catch { return TimeZoneInfo.Utc; }
        }
    }
}
