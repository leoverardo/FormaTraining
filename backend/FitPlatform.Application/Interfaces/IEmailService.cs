namespace FitPlatform.Application.Interfaces;

public interface IEmailService
{
    Task SendPasswordSetupAsync(string toEmail, string toName, string setupLink, string planName);
    Task SendStudentWelcomeAsync(string toEmail, string studentName, string trainerBrand, string setupLink);
    Task SendPasswordResetAsync(string toEmail, string toName, string resetLink);

    Task SendPaymentConfirmedAsync(string toEmail, string toName, string planName, int amountInCents, DateTime paidUntilUtc);
    Task SendPaymentPendingAsync(string toEmail, string toName, string planName, DateTime graceEndsAtUtc);
    Task SendSubscriptionExpiredAsync(string toEmail, string toName, string planName);
    Task SendCancellationScheduledAsync(string toEmail, string toName, string planName, DateTime accessUntilUtc);
}

public sealed record EmailMessage(string ToEmail, string ToName, string Subject, string HtmlBody, string TextBody, string TemplateName);

/// <summary>Transporte de e-mail (Console só em Development, Resend ou SMTP).</summary>
public interface IEmailSender
{
    Task SendAsync(EmailMessage message, CancellationToken cancellationToken = default);
}
