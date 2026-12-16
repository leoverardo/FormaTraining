using FitPlatform.Application.Configuration;
using FitPlatform.Application.Interfaces;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace FitPlatform.Infrastructure.Email;

/// <summary>Monta os e-mails e entrega pelo IEmailSender configurado. Nunca registra links ou tokens.</summary>
public class EmailService : IEmailService
{
    private readonly IEmailSender _sender;
    private readonly EmailOptions _options;
    private readonly ILogger<EmailService> _logger;
    private readonly string _frontendUrl;

    public EmailService(IEmailSender sender, IOptions<EmailOptions> options, IConfiguration configuration, ILogger<EmailService> logger)
    {
        _sender = sender;
        _options = options.Value;
        _logger = logger;
        _frontendUrl = (configuration["FrontendUrl"] ?? "http://localhost:5173").TrimEnd('/');
    }

    private string Brand => string.IsNullOrWhiteSpace(_options.FromName) ? "UpCoach" : _options.FromName;
    private string SubscriptionUrl => $"{_frontendUrl}/trainer/subscription";

    public Task SendPasswordSetupAsync(string toEmail, string toName, string setupLink, string planName)
        => Send(toEmail, toName, "password-setup-trainer", EmailTemplates.PasswordSetup(Brand, toName, planName, setupLink));

    public Task SendStudentWelcomeAsync(string toEmail, string studentName, string trainerBrand, string setupLink)
        => Send(toEmail, studentName, "password-setup-student", EmailTemplates.StudentWelcome(Brand, studentName, trainerBrand, setupLink));

    public Task SendPasswordResetAsync(string toEmail, string toName, string resetLink)
        => Send(toEmail, toName, "password-reset", EmailTemplates.PasswordReset(Brand, toName, resetLink));

    public Task SendPaymentConfirmedAsync(string toEmail, string toName, string planName, int amountInCents, DateTime paidUntilUtc)
        => Send(toEmail, toName, "payment-confirmed", EmailTemplates.PaymentConfirmed(Brand, toName, planName, amountInCents, paidUntilUtc, SubscriptionUrl));

    public Task SendPaymentPendingAsync(string toEmail, string toName, string planName, DateTime graceEndsAtUtc)
        => Send(toEmail, toName, "payment-pending", EmailTemplates.PaymentPending(Brand, toName, planName, graceEndsAtUtc, SubscriptionUrl));

    public Task SendSubscriptionExpiredAsync(string toEmail, string toName, string planName)
        => Send(toEmail, toName, "subscription-expired", EmailTemplates.SubscriptionExpired(Brand, toName, planName, SubscriptionUrl));

    public Task SendCancellationScheduledAsync(string toEmail, string toName, string planName, DateTime accessUntilUtc)
        => Send(toEmail, toName, "cancellation-scheduled", EmailTemplates.CancellationScheduled(Brand, toName, planName, accessUntilUtc, SubscriptionUrl));

    private async Task Send(string toEmail, string toName, string template, (string Subject, string Html, string Text) content)
    {
        await _sender.SendAsync(new EmailMessage(toEmail, toName, content.Subject, content.Html, content.Text, template));
        _logger.LogInformation("E-mail {Template} enviado para {Email}.", template, MaskEmail(toEmail));
    }

    public static string MaskEmail(string email)
    {
        var at = email.IndexOf('@');
        if (at <= 1) return "***";
        return $"{email[0]}***{email[at..]}";
    }
}
