using FitPlatform.Application.Configuration;
using FitPlatform.Infrastructure.Email;

namespace FitPlatform.Api.Configuration;

/// <summary>
/// Falha a subida fora de Development quando faltar configuração crítica:
/// segredo e chave pública do webhook da AbacatePay, provedor de e-mail real e Jwt:Secret.
/// </summary>
public static class StartupConfigurationValidator
{
    private const string JwtPlaceholder = "CHANGE_ME_WITH_ENV_OR_LOCAL_SECRET";

    public static List<string> Validate(IConfiguration configuration, bool isDevelopment)
    {
        var errors = new List<string>();
        var abacate = configuration.GetSection(AbacatePayOptions.SectionName).Get<AbacatePayOptions>() ?? new AbacatePayOptions();
        var email = configuration.GetSection(EmailOptions.SectionName).Get<EmailOptions>() ?? new EmailOptions();
        var jwtSecret = configuration["Jwt:Secret"];

        errors.AddRange(EmailConfigurationValidator.Validate(email, isDevelopment));

        if (string.IsNullOrWhiteSpace(jwtSecret) || jwtSecret.Length < 32)
            errors.Add("Jwt:Secret precisa ter pelo menos 32 caracteres.");

        if (isDevelopment) return errors;

        if (string.Equals(jwtSecret, JwtPlaceholder, StringComparison.Ordinal))
            errors.Add("Jwt:Secret ainda é o placeholder do appsettings.json.");

        // Placeholders do appsettings.Example.json copiados sem substituir.
        foreach (var (key, value) in configuration.AsEnumerable())
        {
            if (value != null && (value.StartsWith("SET_", StringComparison.Ordinal) && value.EndsWith("_VIA_ENV", StringComparison.Ordinal)
                                  || value.Contains("SEU_DOMINIO", StringComparison.Ordinal)))
                errors.Add($"{key} ainda contém um placeholder.");
        }
        if (string.IsNullOrWhiteSpace(abacate.ApiKey))
            errors.Add("AbacatePay:ApiKey é obrigatório.");
        if (string.IsNullOrWhiteSpace(abacate.WebhookSecret))
            errors.Add("AbacatePay:WebhookSecret é obrigatório fora de Development.");
        if (string.IsNullOrWhiteSpace(abacate.WebhookPublicKey))
            errors.Add("AbacatePay:WebhookPublicKey é obrigatório fora de Development (validação HMAC).");
        if (abacate.DevMode && abacate.ApiKey?.StartsWith("abc_prod_", StringComparison.Ordinal) == true)
            errors.Add("AbacatePay:DevMode=true com chave de produção. Ajuste DevMode para false.");
        if (!abacate.DevMode && abacate.ApiKey?.StartsWith("abc_dev_", StringComparison.Ordinal) == true)
            errors.Add("AbacatePay:DevMode=false com chave de Test Mode (abc_dev_).");
        return errors;
    }

    public static void ValidateOrThrow(IConfiguration configuration, IHostEnvironment environment)
    {
        var errors = Validate(configuration, environment.IsDevelopment());
        if (errors.Count > 0)
            throw new InvalidOperationException("Configuração inválida para o ambiente " + environment.EnvironmentName + ":\n - " + string.Join("\n - ", errors));
    }
}
