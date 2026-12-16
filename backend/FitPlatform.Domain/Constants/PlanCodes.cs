namespace FitPlatform.Domain.Constants;

public static class PlanCodes
{
    public const string Essencial = "ESSENCIAL";
    public const string Pro = "PRO";
    public const string ProFundador = "PRO_FUNDADOR";

    // Planos legados: ocultos e indisponíveis para compra, nunca excluídos.
    public const string Basic = "BASIC";
    public const string Growth = "GROWTH";
}

public static class PlanFeatureCodes
{
    public const string Students = "STUDENTS";
    public const string Exercises = "EXERCISES";
    public const string Workouts = "WORKOUTS";
    public const string WorkoutExecution = "WORKOUT_EXECUTION";
    public const string Progress = "PROGRESS";
    public const string CheckIn = "CHECKIN";
    public const string HabitsNutrition = "HABITS_NUTRITION";

    public const string PublicPage = "PUBLIC_PAGE";
    public const string ExploreListing = "EXPLORE_LISTING";
    public const string Leads = "LEADS";
    public const string Chat = "CHAT";
    public const string Schedule = "SCHEDULE";
    public const string Gamification = "GAMIFICATION";
    public const string PostsFeed = "POSTS_FEED";
    public const string ServiceSales = "SERVICE_SALES";

    public static readonly string[] Essencial =
    [
        Students, Exercises, Workouts, WorkoutExecution, Progress, CheckIn, HabitsNutrition
    ];

    public static readonly string[] Pro =
    [
        .. Essencial,
        PublicPage, ExploreListing, Leads, Chat, Schedule, Gamification, PostsFeed, ServiceSales
    ];
}
