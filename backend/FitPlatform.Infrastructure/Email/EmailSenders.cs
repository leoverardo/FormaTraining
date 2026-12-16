using System.Net;
using System.Net.Http.Headers;
using System.Net.Mail;
using System.Text;
using System.Text.Json;
using FitPlatform.Application.Configuration;
using FitPlatform.Application.Interfaces;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace FitPlatform.Infrastructure.Email;

/// <summary>Somente Development: escreve o e-mail (inclusive o link) no log. Bloqueado fora de Development no startup.</summary>
public class ConsoleEmailSender : IEmailSender
{
    private readonly ILogger<ConsoleEmailSender> _logger;
    public ConsoleEmailSender(ILogger<ConsoleEmailSender> logger) => _logger = logger;

    public Task SendAsync(EmailMessage message, CancellationToken cancellationToken = default)
    {
        _logger.LogInformation("[E-MAIL DEV] Para: {Email}\nAssunto: {Subject}\n{Body}", message.ToEmail, message.Subject, message.TextBody);
        return Task.CompletedTask;
    }
}

/// <summary>Resend (https://resend.com/docs/api-reference/emails/send-email).</summary>
public class ResendEmailSender : IEmailSender
{
    private readonly HttpClient _http;
    private readonly EmailOptions _options;
    private readonly ILogger<ResendEmailSender> _logger;

    public ResendEmailSender(HttpClient http, IOptions<EmailOptions> options, ILogger<ResendEmailSender> logger)
    {
        _http = http;
        _options = options.Value;
        _logger = logger;
        _http.BaseAddress = new Uri(_options.Resend.BaseUrl.TrimEnd('/') + "/");
        _http.Timeout = TimeSpan.FromSeconds(15);
    }

    public async Task SendAsync(EmailMessage message, CancellationToken cancellationToken = default)
    {
        using var req = new HttpRequestMessage(HttpMethod.Post, "emails");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _options.Resend.ApiKey);
        var payload = new
        {
            from = $"{_options.FromName} <{_options.FromAddress}>",
            to = new[] { message.ToEmail },
            subject = message.Subject,
            html = message.HtmlBody,
            text = message.TextBody
        };
        req.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");
        using var res = await _http.SendAsync(req, cancellationToken);
        if (!res.IsSuccessStatusCode)
        {
            _logger.LogError("Falha ao enviar e-mail {Template} via Resend. HTTP {StatusCode}", message.TemplateName, (int)res.StatusCode);
            throw new InvalidOperationException($"Falha ao enviar e-mail (Resend HTTP {(int)res.StatusCode}).");
        }
    }
}

public class SmtpEmailSender : IEmailSender
{
    private readonly EmailOptions _options;
    public SmtpEmailSender(IOptions<EmailOptions> options) => _options = options.Value;

    public async Task SendAsync(EmailMessage message, CancellationToken cancellationToken = default)
    {
        using var mail = new MailMessage
        {
            From = new MailAddress(_options.FromAddress, _options.FromName),
            Subject = message.Subject,
            Body = message.HtmlBody,
            IsBodyHtml = true,
            BodyEncoding = Encoding.UTF8,
            SubjectEncoding = Encoding.UTF8
        };
        mail.To.Add(new MailAddress(message.ToEmail, message.ToName));
        mail.AlternateViews.Add(AlternateView.CreateAlternateViewFromString(message.TextBody, Encoding.UTF8, "text/plain"));

        using var client = new SmtpClient(_options.Smtp.Host, _options.Smtp.Port)
        {
            EnableSsl = _options.Smtp.EnableSsl,
            Credentials = string.IsNullOrWhiteSpace(_options.Smtp.Username)
                ? null
                : new NetworkCredential(_options.Smtp.Username, _options.Smtp.Password)
        };
        await client.SendMailAsync(mail, cancellationToken);
    }
}

public static class EmailConfigurationValidator
{
    /// <summary>Erros de configuração de e-mail. Fora de Development o Console não é aceito.</summary>
    public static List<string> Validate(EmailOptions options, bool isDevelopment)
    {
        var errors = new List<string>();
        var provider = (options.Provider ?? string.Empty).Trim();
        if (provider.Equals("Console", StringComparison.OrdinalIgnoreCase) || provider.Length == 0)
        {
            if (!isDevelopment) errors.Add("Email:Provider precisa ser 'Resend' ou 'Smtp' fora de Development.");
            return errors;
        }
        if (string.IsNullOrWhiteSpace(options.FromAddress)) errors.Add("Email:FromAddress é obrigatório.");
        if (provider.Equals("Resend", StringComparison.OrdinalIgnoreCase))
        {
            if (string.IsNullOrWhiteSpace(options.Resend.ApiKey)) errors.Add("Email:Resend:ApiKey é obrigatório.");
        }
        else if (provider.Equals("Smtp", StringComparison.OrdinalIgnoreCase))
        {
            if (string.IsNullOrWhiteSpace(options.Smtp.Host)) errors.Add("Email:Smtp:Host é obrigatório.");
        }
        else
        {
            errors.Add($"Email:Provider '{provider}' desconhecido. Use Resend ou Smtp.");
        }
        return errors;
    }
}
