namespace FitPlatform.Application.Configuration;

public class EmailOptions
{
    public const string SectionName = "Email";

    /// <summary>Console (só Development), Resend ou Smtp.</summary>
    public string Provider { get; set; } = "Console";
    public string FromAddress { get; set; } = string.Empty;
    public string FromName { get; set; } = "UpCoach";
    public ResendEmailOptions Resend { get; set; } = new();
    public SmtpEmailOptions Smtp { get; set; } = new();
}

public class ResendEmailOptions
{
    public string ApiKey { get; set; } = string.Empty;
    public string BaseUrl { get; set; } = "https://api.resend.com";
}

public class SmtpEmailOptions
{
    public string Host { get; set; } = string.Empty;
    public int Port { get; set; } = 587;
    public string Username { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
    public bool EnableSsl { get; set; } = true;
}
