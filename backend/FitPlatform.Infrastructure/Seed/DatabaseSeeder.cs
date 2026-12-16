using FitPlatform.Domain.Constants;
using FitPlatform.Domain.Entities;
using FitPlatform.Domain.Enums;
using FitPlatform.Infrastructure.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace FitPlatform.Infrastructure.Seed;

public static class DatabaseSeeder
{
    private sealed record CatalogPlan(string Code, string Name, string Description, decimal MonthlyPrice, int MaxStudents, bool Unlimited, bool IsPublic, int[] FinalPrices, string[] Features);

    // Mesmo catálogo da migration V23 (fonte da verdade em SQL Server). Usado em bancos vazios e nos testes.
    private static readonly CatalogPlan[] Catalog =
    {
        new(PlanCodes.Essencial, "Essencial", "Para organizar alunos, treinos e evolução em um só lugar.", 29.90m, 15, false, true,
            [2990, 8073, 15249, 28704], PlanFeatureCodes.Essencial),
        new(PlanCodes.Pro, "Pro", "Alunos ilimitados, página pública, Explore, leads, chat, agenda e gamificação.", 59.90m, 0, true, true,
            [5990, 16173, 30549, 57504], PlanFeatureCodes.Pro),
        new(PlanCodes.ProFundador, "Pro Fundador", "Oferta de lançamento: tudo do Pro por R$ 29,90/mês.", 29.90m, 0, true, false,
            [2990], PlanFeatureCodes.Pro)
    };

    private static readonly (BillingFrequency Cycle, int Months, decimal Discount)[] Cycles =
    {
        (BillingFrequency.Monthly, 1, 0m), (BillingFrequency.Quarterly, 3, 10m), (BillingFrequency.Semiannual, 6, 15m), (BillingFrequency.Yearly, 12, 20m)
    };

    /// <summary>Garante ESSENCIAL, PRO e PRO_FUNDADOR com preços, opções e features. Idempotente; não mexe em IDs de produto.</summary>
    public static async Task EnsurePlanCatalogAsync(AppDbContext context)
    {
        var features = await context.PlatformFeatures.ToListAsync();
        foreach (var code in PlanFeatureCodes.Pro)
        {
            if (features.Any(f => f.Code == code)) continue;
            var feature = new PlatformFeature { Id = Guid.NewGuid(), Code = code, Name = code, Active = true };
            context.PlatformFeatures.Add(feature);
            features.Add(feature);
        }

        foreach (var def in Catalog)
        {
            var plan = await context.PlatformPlans.FirstOrDefaultAsync(p => p.Code == def.Code);
            if (plan == null)
            {
                plan = new PlatformPlan
                {
                    Id = Guid.NewGuid(), Code = def.Code, Name = def.Name, Description = def.Description, MonthlyPrice = def.MonthlyPrice,
                    MaxActiveStudents = def.MaxStudents, HasUnlimitedStudents = def.Unlimited, Active = true, IsPublic = def.IsPublic,
                    IsComingSoon = false, IsAvailableForPurchase = true
                };
                context.PlatformPlans.Add(plan);
            }

            for (var i = 0; i < def.FinalPrices.Length; i++)
            {
                var (cycle, months, discount) = Cycles[i];
                var final = def.FinalPrices[i];
                if (!await context.PlatformPlanPrices.AnyAsync(p => p.PlatformPlanId == plan.Id && p.BillingCycle == cycle))
                    context.PlatformPlanPrices.Add(new PlatformPlanPrice { Id = Guid.NewGuid(), PlatformPlanId = plan.Id, BillingCycle = cycle, Price = final / 100m, Active = true });
                if (!await context.PlanBillingOptions.AnyAsync(o => o.PlatformPlanId == plan.Id && o.BillingCycle == cycle))
                    context.PlanBillingOptions.Add(new PlanBillingOption
                    {
                        Id = Guid.NewGuid(), PlatformPlanId = plan.Id, BillingCycle = cycle, MonthsCount = months, CycleDiscountPercent = discount,
                        BasePriceInCents = (int)(def.MonthlyPrice * 100) * months, FinalPriceInCents = final, IsActive = true
                    });
            }

            foreach (var feature in features.Where(f => PlanFeatureCodes.Pro.Contains(f.Code)))
            {
                if (await context.PlatformPlanFeatures.AnyAsync(pf => pf.PlatformPlanId == plan.Id && pf.PlatformFeatureId == feature.Id)) continue;
                context.PlatformPlanFeatures.Add(new PlatformPlanFeature
                {
                    Id = Guid.NewGuid(), PlatformPlanId = plan.Id, PlatformFeatureId = feature.Id, Enabled = def.Features.Contains(feature.Code)
                });
            }
        }
        await context.SaveChangesAsync();
    }

    public static async Task SeedAsync(AppDbContext context)
    {
        await EnsurePlanCatalogAsync(context);
        if (await context.Users.AnyAsync()) return;

        var proPlan = await context.PlatformPlans.FirstAsync(p => p.Code == PlanCodes.Pro);
        var proMonthlyPrice = await context.PlatformPlanPrices.FirstAsync(p => p.PlatformPlanId == proPlan.Id && p.BillingCycle == BillingFrequency.Monthly);
        var proMonthlyOption = await context.PlanBillingOptions.FirstAsync(o => o.PlatformPlanId == proPlan.Id && o.BillingCycle == BillingFrequency.Monthly);

        // Users (somente para ambientes locais: o SeedAsync só roda quando não há usuários)
        var ownerUser = new User { Id = Guid.NewGuid(), Name = "Admin Plataforma", Email = "admin@test.com", PasswordHash = BCrypt.Net.BCrypt.HashPassword("123456"), Role = UserRole.Owner, IsActive = true };
        var trainerUser = new User { Id = Guid.NewGuid(), Name = "Carlos Trainer", Email = "trainer@test.com", PasswordHash = BCrypt.Net.BCrypt.HashPassword("123456"), Role = UserRole.Trainer, IsActive = true };
        var studentUser = new User { Id = Guid.NewGuid(), Name = "João Silva", Email = "aluno@test.com", PasswordHash = BCrypt.Net.BCrypt.HashPassword("123456"), Role = UserRole.Student, IsActive = true };
        await context.Users.AddRangeAsync(ownerUser, trainerUser, studentUser);

        var trainer = new Trainer
        {
            Id = Guid.NewGuid(), UserId = trainerUser.Id, BrandName = "Carlos Trainer Consultoria",
            Phone = "(11) 99999-9999", Bio = "Personal trainer com 10 anos de experiência.",
            CREF = "012345-G/SP", City = "São Paulo", State = "SP"
        };
        await context.Trainers.AddAsync(trainer);

        var student = new Student { Id = Guid.NewGuid(), UserId = studentUser.Id, TrainerId = trainer.Id, Phone = "(11) 88888-8888", Goal = "Hipertrofia", Notes = "Sem lesões", Status = StudentStatus.Active };
        await context.Students.AddAsync(student);

        var subscription = new TrainerSubscription
        {
            Id = Guid.NewGuid(), TrainerId = trainer.Id, PlatformPlanId = proPlan.Id,
            PlatformPlanPriceId = proMonthlyPrice.Id, PlanBillingOptionId = proMonthlyOption.Id, BillingCycle = BillingFrequency.Monthly,
            Status = TrainerSubscriptionStatus.Active, StartDate = DateTime.UtcNow, EndDate = DateTime.UtcNow.AddMonths(1),
            Provider = "Seed", FinalAmountInCents = proMonthlyOption.FinalPriceInCents, ContractedPriceInCents = proMonthlyOption.FinalPriceInCents
        };
        await context.TrainerSubscriptions.AddAsync(subscription);

        var ex1 = new Exercise { Id = Guid.NewGuid(), TrainerId = trainer.Id, Name = "Supino Reto", MuscleGroup = "Peitoral", Description = "Exercício clássico para peitoral", Instructions = "Deite no banco, segure a barra, desça até o peito e empurre.", Level = ExerciseLevel.Intermediate };
        var ex2 = new Exercise { Id = Guid.NewGuid(), TrainerId = trainer.Id, Name = "Agachamento Livre", MuscleGroup = "Quadríceps", Description = "Exercício composto para membros inferiores", Instructions = "Fique em pé com os pés na largura dos ombros, dobre os joelhos.", Level = ExerciseLevel.Intermediate };
        var ex3 = new Exercise { Id = Guid.NewGuid(), TrainerId = trainer.Id, Name = "Remada Curvada", MuscleGroup = "Costas", Description = "Exercício para dorsal", Instructions = "Incline o tronco, segure a barra e puxe até o abdômen.", Level = ExerciseLevel.Intermediate };
        var ex4 = new Exercise { Id = Guid.NewGuid(), TrainerId = trainer.Id, Name = "Rosca Direta", MuscleGroup = "Bíceps", Description = "Exercício para bíceps", Instructions = "Em pé, segure a barra e flexione os cotovelos.", Level = ExerciseLevel.Beginner };
        var ex5 = new Exercise { Id = Guid.NewGuid(), TrainerId = trainer.Id, Name = "Tríceps Pulley", MuscleGroup = "Tríceps", Description = "Exercício para tríceps", Instructions = "No cabo, empurre a barra para baixo estendendo os cotovelos.", Level = ExerciseLevel.Beginner };
        await context.Exercises.AddRangeAsync(ex1, ex2, ex3, ex4, ex5);

        var workoutA = new Workout { Id = Guid.NewGuid(), TrainerId = trainer.Id, Name = "Treino A - Peito e Tríceps", Goal = "Hipertrofia de Peito e Tríceps", Level = ExerciseLevel.Intermediate, Status = WorkoutStatus.Active };
        var workoutB = new Workout { Id = Guid.NewGuid(), TrainerId = trainer.Id, Name = "Treino B - Costas e Bíceps", Goal = "Hipertrofia de Costas e Bíceps", Level = ExerciseLevel.Intermediate, Status = WorkoutStatus.Active };
        await context.Workouts.AddRangeAsync(workoutA, workoutB);

        await context.WorkoutExercises.AddRangeAsync(
            new WorkoutExercise { Id = Guid.NewGuid(), WorkoutId = workoutA.Id, ExerciseId = ex1.Id, Sets = 4, Reps = "8-12", SuggestedLoad = "80kg", RestSeconds = 90, OrderIndex = 1 },
            new WorkoutExercise { Id = Guid.NewGuid(), WorkoutId = workoutA.Id, ExerciseId = ex5.Id, Sets = 3, Reps = "12-15", SuggestedLoad = "30kg", RestSeconds = 60, OrderIndex = 2 },
            new WorkoutExercise { Id = Guid.NewGuid(), WorkoutId = workoutB.Id, ExerciseId = ex3.Id, Sets = 4, Reps = "8-12", SuggestedLoad = "70kg", RestSeconds = 90, OrderIndex = 1 },
            new WorkoutExercise { Id = Guid.NewGuid(), WorkoutId = workoutB.Id, ExerciseId = ex4.Id, Sets = 3, Reps = "12-15", SuggestedLoad = "25kg", RestSeconds = 60, OrderIndex = 2 }
        );

        await context.StudentWorkoutSchedules.AddRangeAsync(
            new StudentWorkoutSchedule { Id = Guid.NewGuid(), TrainerId = trainer.Id, StudentId = student.Id, WorkoutId = workoutA.Id, DayOfWeek = 1, Notes = "Foco na execução" },
            new StudentWorkoutSchedule { Id = Guid.NewGuid(), TrainerId = trainer.Id, StudentId = student.Id, WorkoutId = workoutB.Id, DayOfWeek = 3, Notes = "Aumentar carga no remada" },
            new StudentWorkoutSchedule { Id = Guid.NewGuid(), TrainerId = trainer.Id, StudentId = student.Id, WorkoutId = workoutA.Id, DayOfWeek = 5 }
        );

        // Posts com visibility/tags/publishedAt
        var publishedAt1 = DateTime.UtcNow.AddDays(-15);
        var publishedAt2 = DateTime.UtcNow.AddDays(-10);
        var publishedAt3 = DateTime.UtcNow.AddDays(-5);
        var publishedAt4 = DateTime.UtcNow.AddDays(-2);

        await context.Posts.AddRangeAsync(
            new Post
            {
                Id = Guid.NewGuid(), TrainerId = trainer.Id,
                Title = "Dicas de Nutrição Pós-Treino",
                Description = "Após o treino, consuma proteínas e carboidratos em até 30 minutos para potencializar a recuperação muscular. Uma boa opção é whey protein com banana.",
                Status = PostStatus.Published, Visibility = PostVisibility.Public,
                Tags = "Nutrição,Dicas,Recuperação", PublishedAt = publishedAt1
            },
            new Post
            {
                Id = Guid.NewGuid(), TrainerId = trainer.Id,
                Title = "3 erros comuns no treino de peito",
                Description = "Evite erros que sabotam o seu desenvolvimento. Aprenda a corrigir a postura, a amplitude e o controle do movimento no supino.",
                Status = PostStatus.Published, Visibility = PostVisibility.Public,
                Tags = "Hipertrofia,Treino,Dicas", PublishedAt = publishedAt2
            },
            new Post
            {
                Id = Guid.NewGuid(), TrainerId = trainer.Id,
                Title = "Como ajustar sua carga com segurança",
                Description = "Progredir de carga é fundamental para evolução. Aprenda o método de sobrecarga progressiva sem se machucar.",
                Status = PostStatus.Published, Visibility = PostVisibility.StudentsOnly,
                Tags = "Treino,Força,Evolução", PublishedAt = publishedAt3
            },
            new Post
            {
                Id = Guid.NewGuid(), TrainerId = trainer.Id,
                Title = "A importância do descanso na hipertrofia",
                Description = "Muitos alunos subestimam o descanso. Saiba por que dormir bem e ter dias de recuperação é essencial para ganhar músculo.",
                Status = PostStatus.Published, Visibility = PostVisibility.Public,
                Tags = "Hipertrofia,Descanso,Sono", PublishedAt = publishedAt4
            },
            new Post
            {
                Id = Guid.NewGuid(), TrainerId = trainer.Id,
                Title = "Planejamento semanal exclusivo para alunos",
                Description = "Confira o planejamento desta semana com ajustes personalizados para cada objetivo.",
                Status = PostStatus.Published, Visibility = PostVisibility.StudentsOnly,
                Tags = "Planejamento,Exclusivo", PublishedAt = DateTime.UtcNow
            }
        );

        // 2 progress records para João (para ter comparação)
        await context.StudentProgressRecords.AddRangeAsync(
            new StudentProgress
            {
                Id = Guid.NewGuid(), StudentId = student.Id, TrainerId = trainer.Id,
                Weight = 85.0m, Height = 178m, Chest = 98m, Waist = 88m, Abdomen = 91m,
                Hip = 99m, BodyFatPercentage = 18.5m,
                ProgressDate = DateTime.UtcNow.AddMonths(-2),
                CreatedByUserId = trainerUser.Id, CreatedByRole = ProgressCreatedByRole.Trainer,
                Notes = "Avaliação inicial — início do programa"
            },
            new StudentProgress
            {
                Id = Guid.NewGuid(), StudentId = student.Id, TrainerId = trainer.Id,
                Weight = 82.5m, Height = 178m, Chest = 100m, Waist = 85m, Abdomen = 88m,
                Hip = 97m, BodyFatPercentage = 16.2m,
                ProgressDate = DateTime.UtcNow.AddMonths(-1),
                CreatedByUserId = trainerUser.Id, CreatedByRole = ProgressCreatedByRole.Trainer,
                Notes = "Boa evolução no primeiro mês. Continuar com déficit calórico moderado."
            },
            new StudentProgress
            {
                Id = Guid.NewGuid(), StudentId = student.Id, TrainerId = trainer.Id,
                Weight = 80.3m, Height = 178m, Chest = 102m, Waist = 82m, Abdomen = 85m,
                Hip = 96m, BodyFatPercentage = 14.8m,
                ProgressDate = DateTime.UtcNow.AddDays(-7),
                CreatedByUserId = studentUser.Id, CreatedByRole = ProgressCreatedByRole.Student,
                Notes = "Me sinto muito melhor! Roupas estão mais folgadas."
            }
        );

        // Progress photos para João
        await context.StudentProgressPhotos.AddRangeAsync(
            new StudentProgressPhoto
            {
                Id = Guid.NewGuid(), StudentId = student.Id, TrainerId = trainer.Id,
                ImageUrl = "https://placehold.co/400x600/1a1a2e/ffffff?text=Antes",
                Description = "Foto inicial — frente",
                PhotoDate = DateTime.UtcNow.AddMonths(-2),
                CreatedByUserId = trainerUser.Id, CreatedByRole = ProgressCreatedByRole.Trainer
            },
            new StudentProgressPhoto
            {
                Id = Guid.NewGuid(), StudentId = student.Id, TrainerId = trainer.Id,
                ImageUrl = "https://placehold.co/400x600/16213e/ffffff?text=1+Mês",
                Description = "Foto com 1 mês de treino — frente",
                PhotoDate = DateTime.UtcNow.AddMonths(-1),
                CreatedByUserId = trainerUser.Id, CreatedByRole = ProgressCreatedByRole.Trainer
            },
            new StudentProgressPhoto
            {
                Id = Guid.NewGuid(), StudentId = student.Id, TrainerId = trainer.Id,
                ImageUrl = "https://placehold.co/400x600/0f3460/ffffff?text=2+Meses",
                Description = "Foto com 2 meses de treino — frente",
                PhotoDate = DateTime.UtcNow.AddDays(-7),
                CreatedByUserId = studentUser.Id, CreatedByRole = ProgressCreatedByRole.Student
            }
        );

        // Testimonial published
        await context.StudentTestimonials.AddAsync(new StudentTestimonial
        {
            Id = Guid.NewGuid(), TrainerId = trainer.Id, StudentId = student.Id,
            Text = "O Carlos é incrível! Em 2 meses já perdi 5kg e ganhei muito mais disposição. Os treinos são desafiadores mas sempre dentro do meu limite. Super recomendo!",
            Rating = 5, ApprovedByStudent = true, Published = true
        });

        // Transformation published
        await context.StudentTransformations.AddAsync(new StudentTransformation
        {
            Id = Guid.NewGuid(), TrainerId = trainer.Id, StudentId = student.Id,
            BeforePhotoUrl = "https://placehold.co/400x600/1a1a2e/ffffff?text=Antes",
            AfterPhotoUrl = "https://placehold.co/400x600/0f3460/ffffff?text=Depois",
            Description = "Transformação em 2 meses: -4.7kg de gordura, +músculo e muito mais disposição!",
            ApprovedByStudent = true, Published = true
        });

        // Configurar página pública do trainer
        trainer.PublicSlug = "carlos-trainer";
        trainer.PublicPageEnabled = true;
        trainer.PublicSearchEnabled = true;
        trainer.AcceptingStudents = true;
        trainer.PublicHeadline = "Personal Trainer Especialista em Hipertrofia";
        trainer.PublicDescription = "Ajudo você a transformar seu corpo com treinos personalizados e acompanhamento completo. 10 anos de experiência, mais de 200 alunos transformados.";
        trainer.WhatsappNumber = "11999999999";
        trainer.ShowTestimonials = true;
        trainer.ShowInstagram = true;
        trainer.Instagram = "@carlostrainer";
        trainer.ProfilePhotoUrl = "https://placehold.co/400x400/1a1a2e/ffffff?text=CT";
        trainer.BannerUrl = "https://placehold.co/1200x400/0f3460/ffffff?text=Carlos+Trainer";
        trainer.PrimaryColor = "#0f3460";
        trainer.SecondaryColor = "#e94560";
        trainer.ServiceMode = "Hybrid";
        trainer.Latitude = -23.550520;
        trainer.Longitude = -46.633308;
        trainer.Specialties = "Hipertrofia,Emagrecimento,Consultoria Online";

        // Features de plano: criadas por EnsurePlanCatalogAsync (migration V23 em SQL Server).

        // Exercise library (20 exercises)
        var libItems = new[]
        {
            ("Supino Reto com Barra", "Peitoral", ExerciseLevel.Intermediate), ("Supino Inclinado com Halteres", "Peitoral", ExerciseLevel.Intermediate),
            ("Crucifixo", "Peitoral", ExerciseLevel.Beginner), ("Agachamento Livre", "Quadríceps", ExerciseLevel.Intermediate),
            ("Leg Press 45°", "Quadríceps", ExerciseLevel.Beginner), ("Afundo", "Quadríceps", ExerciseLevel.Beginner),
            ("Levantamento Terra", "Posterior/Lombar", ExerciseLevel.Advanced), ("Cadeira Extensora", "Quadríceps", ExerciseLevel.Beginner),
            ("Mesa Flexora", "Posterior", ExerciseLevel.Beginner), ("Panturrilha em Pé", "Panturrilha", ExerciseLevel.Beginner),
            ("Remada Curvada", "Costas", ExerciseLevel.Intermediate), ("Puxada Frontal", "Costas", ExerciseLevel.Beginner),
            ("Remada Unilateral", "Costas", ExerciseLevel.Intermediate), ("Rosca Direta", "Bíceps", ExerciseLevel.Beginner),
            ("Rosca Alternada", "Bíceps", ExerciseLevel.Beginner), ("Tríceps Pulley", "Tríceps", ExerciseLevel.Beginner),
            ("Tríceps Testa", "Tríceps", ExerciseLevel.Intermediate), ("Desenvolvimento com Halteres", "Ombros", ExerciseLevel.Intermediate),
            ("Elevação Lateral", "Ombros", ExerciseLevel.Beginner), ("Abdominal Crunch", "Abdômen", ExerciseLevel.Beginner),
        };
        var libEntities = libItems.Select(l => new ExerciseLibraryItem { Id = Guid.NewGuid(), Name = l.Item1, MuscleGroup = l.Item2, Level = l.Item3, IsActive = true }).ToList();
        await context.ExerciseLibraryItems.AddRangeAsync(libEntities);

        // Workout templates
        var tplHyper = new WorkoutTemplate { Id = Guid.NewGuid(), Name = "Hipertrofia Iniciante", Goal = "Hipertrofia", Level = ExerciseLevel.Beginner, IsActive = true };
        var tplFat = new WorkoutTemplate { Id = Guid.NewGuid(), Name = "Emagrecimento", Goal = "Emagrecimento", Level = ExerciseLevel.Beginner, IsActive = true };
        await context.WorkoutTemplates.AddRangeAsync(tplHyper, tplFat);

        var supino = libEntities.First(l => l.Name == "Supino Reto com Barra");
        var agach = libEntities.First(l => l.Name == "Agachamento Livre");
        var remada = libEntities.First(l => l.Name == "Remada Curvada");
        var rosca = libEntities.First(l => l.Name == "Rosca Direta");
        var tricep = libEntities.First(l => l.Name == "Tríceps Pulley");

        await context.WorkoutTemplateExercises.AddRangeAsync(
            new WorkoutTemplateExercise { Id = Guid.NewGuid(), WorkoutTemplateId = tplHyper.Id, ExerciseLibraryItemId = supino.Id, Sets = 4, Reps = "8-12", RestSeconds = 90, OrderIndex = 1 },
            new WorkoutTemplateExercise { Id = Guid.NewGuid(), WorkoutTemplateId = tplHyper.Id, ExerciseLibraryItemId = agach.Id, Sets = 4, Reps = "8-12", RestSeconds = 90, OrderIndex = 2 },
            new WorkoutTemplateExercise { Id = Guid.NewGuid(), WorkoutTemplateId = tplHyper.Id, ExerciseLibraryItemId = remada.Id, Sets = 3, Reps = "10-12", RestSeconds = 75, OrderIndex = 3 },
            new WorkoutTemplateExercise { Id = Guid.NewGuid(), WorkoutTemplateId = tplFat.Id, ExerciseLibraryItemId = agach.Id, Sets = 4, Reps = "15-20", RestSeconds = 45, OrderIndex = 1 },
            new WorkoutTemplateExercise { Id = Guid.NewGuid(), WorkoutTemplateId = tplFat.Id, ExerciseLibraryItemId = rosca.Id, Sets = 3, Reps = "15", RestSeconds = 30, OrderIndex = 2 },
            new WorkoutTemplateExercise { Id = Guid.NewGuid(), WorkoutTemplateId = tplFat.Id, ExerciseLibraryItemId = tricep.Id, Sets = 3, Reps = "15", RestSeconds = 30, OrderIndex = 3 }
        );

        // Terms
        await context.TermsDocuments.AddRangeAsync(
            new TermsDocument { Id = Guid.NewGuid(), Type = TermsType.TermsOfUse, Version = "1.0", Title = "Termos de Uso", Content = "Ao usar a FitPlatform você concorda com os termos de uso.", Active = true },
            new TermsDocument { Id = Guid.NewGuid(), Type = TermsType.PrivacyPolicy, Version = "1.0", Title = "Política de Privacidade", Content = "Seus dados são tratados conforme a LGPD.", Active = true },
            new TermsDocument { Id = Guid.NewGuid(), Type = TermsType.ProgressPhotoConsent, Version = "1.0", Title = "Consentimento para Fotos de Progresso", Content = "Suas fotos são privadas e visíveis apenas para você e seu personal trainer.", Active = true }
        );

        await context.PrivacyPolicyVersions.AddRangeAsync(
            new PrivacyPolicyVersion
            {
                DocumentType = LegalDocumentType.PrivacyPolicy,
                Version = "1.0.0",
                Title = "Politica de Privacidade - Forma Training",
                ContentMarkdown = "Texto inicial de produto. Revisao juridica final obrigatoria antes da publicacao comercial.\n\n# Politica de Privacidade\n\nA {{COMPANY_NAME}} trata dados cadastrais, comerciais, de treino, habitos, nutricao, agenda, chat, midia e geolocalizacao conforme esta politica. Contato: {{PRIVACY_CONTACT_EMAIL}}.",
                IsActive = true,
                PublishedAt = DateTime.UtcNow
            },
            new PrivacyPolicyVersion
            {
                DocumentType = LegalDocumentType.TermsOfUse,
                Version = "1.0.0",
                Title = "Termos de Uso - Forma Training",
                ContentMarkdown = "Texto inicial de produto. Revisao juridica final obrigatoria antes da publicacao comercial.\n\n# Termos de Uso\n\nA {{COMPANY_NAME}} disponibiliza um SaaS para trainers e students, com regras de uso, cobranca e perfil publico.",
                IsActive = true,
                PublishedAt = DateTime.UtcNow
            });

        await context.ConsentDefinitions.AddRangeAsync(
            new ConsentDefinition { Code = "PUBLIC_PROFILE_VISIBILITY", Name = "Exibicao de perfil publico", Description = "Permitir que meu perfil publico seja exibido na pagina de exploracao e em URL publica.", Category = "PublicProfile", IsRequired = false, IsActive = true },
            new ConsentDefinition { Code = "GEOLOCATION_FOR_EXPLORE", Name = "Uso de geolocalizacao no Explore", Description = "Permitir uso da minha localizacao aproximada para buscar trainers proximos.", Category = "Explore", IsRequired = false, IsActive = true },
            new ConsentDefinition { Code = "MARKETING_EMAIL", Name = "Marketing por e-mail", Description = "Aceito receber novidades, promocoes e conteudos da Forma Training por e-mail.", Category = "Marketing", IsRequired = false, IsActive = true },
            new ConsentDefinition { Code = "MARKETING_WHATSAPP", Name = "Marketing por WhatsApp", Description = "Aceito receber novidades, promocoes e conteudos da Forma Training por WhatsApp.", Category = "Marketing", IsRequired = false, IsActive = true },
            new ConsentDefinition { Code = "HEALTH_RELATED_DATA_PROCESSING", Name = "Aviso sobre dados de saude e evolucao", Description = "Texto editavel para revisao juridica: ciente do tratamento de dados relacionados a treino, evolucao corporal, habitos e orientacoes para prestacao da plataforma.", Category = "SensitiveData", IsRequired = true, IsActive = true });

        await context.DataProcessorVendors.AddRangeAsync(
            new DataProcessorVendor { Name = "AbacatePay", Purpose = "Processamento de pagamentos e assinaturas", DataCategories = "Dados de cobranca e identificadores transacionais", CountryOrRegion = "Brasil", HasInternationalTransfer = false, IsActive = true, PrivacyPolicyReference = "https://abacatepay.com" },
            new DataProcessorVendor { Name = "Cloudinary", Purpose = "Armazenamento e entrega de midia", DataCategories = "Imagens e videos enviados pelos usuarios", CountryOrRegion = "Global", HasInternationalTransfer = true, IsActive = true, PrivacyPolicyReference = "https://cloudinary.com/privacy" },
            new DataProcessorVendor { Name = "Hosting Provider", Purpose = "Hospedagem da aplicacao", DataCategories = "Dados de aplicacao e logs tecnicos", CountryOrRegion = "A definir", HasInternationalTransfer = true, IsActive = true });
        // Sample check-in for João Silva
        var weekStart = DateTime.UtcNow.AddDays(-(int)DateTime.UtcNow.DayOfWeek);
        await context.StudentWeeklyCheckIns.AddAsync(new StudentWeeklyCheckIn
        {
            Id = Guid.NewGuid(), StudentId = student.Id, TrainerId = trainer.Id,
            WeekStartDate = weekStart, WeekEndDate = weekStart.AddDays(6),
            Weight = 82.0m, MoodLevel = 4, EnergyLevel = 3, SleepQuality = 4,
            DietAdherence = 3, TrainingAdherence = 5, CompletedWorkoutsCount = 3,
            HasPain = false, Notes = "Boa semana, consegui fazer todos os treinos."
        });

        // Sample anamnesis
        await context.StudentAnamnesisRecords.AddAsync(new StudentAnamnesis
        {
            Id = Guid.NewGuid(), StudentId = student.Id, TrainerId = trainer.Id,
            MainGoal = "Hipertrofia e ganho de força", TrainingExperience = "2 anos de musculação",
            Injuries = "Nenhuma lesão ativa", HealthRestrictions = "Nenhuma",
            AvailableDaysPerWeek = 4, TrainingLocation = "Academia",
            AvailableEquipment = "Equipamento completo de academia", SleepQuality = 4,
            StressLevel = 3, FoodRoutineNotes = "Come bem, faz suplementação básica",
            SubmittedAt = DateTime.UtcNow.AddDays(-7)
        });

        await context.SaveChangesAsync();
    }

    // Enriquece dados existentes de forma idempotente (runs always after SeedAsync)
    public static async Task EnrichExistingDataAsync(AppDbContext context)
    {
        Trainer? trainer;
        try
        {
            trainer = await context.Trainers
                .FirstOrDefaultAsync(t => t.PublicSlug == null || t.PublicSlug == "");
        }
        catch (SqlException ex) when (ex.Number is 207 or 208)
        {
            return;
        }

        if (trainer == null) return; // Already enriched or no trainer

        trainer.PublicSlug = "carlos-trainer";
        trainer.PublicPageEnabled = true;
        trainer.PublicSearchEnabled = true;
        trainer.AcceptingStudents = true;
        trainer.PublicHeadline = "Personal Trainer Especialista em Hipertrofia";
        trainer.PublicDescription = "Ajudo você a transformar seu corpo com treinos personalizados e acompanhamento completo. 10 anos de experiência, mais de 200 alunos transformados.";
        trainer.WhatsappNumber = "11999999999";
        trainer.ShowTestimonials = true;
        trainer.ShowInstagram = true;
        trainer.Instagram = "@carlostrainer";
        trainer.ProfilePhotoUrl ??= "https://placehold.co/400x400/1a1a2e/ffffff?text=CT";
        trainer.BannerUrl ??= "https://placehold.co/1200x400/0f3460/ffffff?text=Carlos+Trainer";
        trainer.PrimaryColor ??= "#0f3460";
        trainer.SecondaryColor ??= "#e94560";
        trainer.ServiceMode ??= "Hybrid";
        trainer.Latitude ??= -23.550520;
        trainer.Longitude ??= -46.633308;
        trainer.Specialties ??= "Hipertrofia,Emagrecimento,Consultoria Online";

        // Add public posts if none exist with Visibility field
        var hasPublicPosts = await context.Posts
            .AnyAsync(p => p.TrainerId == trainer.Id && p.Visibility == PostVisibility.Public);

        if (!hasPublicPosts)
        {
            var existingPosts = await context.Posts.Where(p => p.TrainerId == trainer.Id).ToListAsync();
            foreach (var post in existingPosts)
            {
                post.Visibility = PostVisibility.Public;
                post.PublishedAt ??= post.CreatedAt;
            }
        }

        await context.SaveChangesAsync();

        // Add extra published posts if fewer than 3 public posts
        var publicPostsCount = await context.Posts
            .CountAsync(p => p.TrainerId == trainer.Id && p.Status == PostStatus.Published && p.Visibility == PostVisibility.Public);

        if (publicPostsCount < 3)
        {
            await context.Posts.AddRangeAsync(
                new Post
                {
                    Id = Guid.NewGuid(), TrainerId = trainer.Id,
                    Title = "3 erros comuns no treino de peito",
                    Description = "Evite erros que sabotam o seu desenvolvimento. Aprenda a corrigir a postura, a amplitude e o controle do movimento no supino.",
                    Status = PostStatus.Published, Visibility = PostVisibility.Public,
                    Tags = "Hipertrofia,Treino,Dicas", PublishedAt = DateTime.UtcNow.AddDays(-10)
                },
                new Post
                {
                    Id = Guid.NewGuid(), TrainerId = trainer.Id,
                    Title = "A importância do descanso na hipertrofia",
                    Description = "Muitos alunos subestimam o descanso. Saiba por que dormir bem e ter dias de recuperação é essencial para ganhar músculo.",
                    Status = PostStatus.Published, Visibility = PostVisibility.Public,
                    Tags = "Hipertrofia,Descanso,Sono", PublishedAt = DateTime.UtcNow.AddDays(-5)
                }
            );
        }

        // Add testimonial if none published
        var hasTestimonial = await context.StudentTestimonials
            .AnyAsync(t => t.TrainerId == trainer.Id && t.Published);
        if (!hasTestimonial)
        {
            var student = await context.Students.FirstOrDefaultAsync(s => s.TrainerId == trainer.Id);
            if (student != null)
            {
                context.StudentTestimonials.Add(new StudentTestimonial
                {
                    Id = Guid.NewGuid(), TrainerId = trainer.Id, StudentId = student.Id,
                    Text = "O Carlos é incrível! Em 2 meses já perdi 5kg e ganhei muito mais disposição. Super recomendo!",
                    Rating = 5, ApprovedByStudent = true, Published = true
                });
            }
        }

        // Add transformation if none published
        var hasTransformation = await context.StudentTransformations
            .AnyAsync(t => t.TrainerId == trainer.Id && t.Published);
        if (!hasTransformation)
        {
            var student = await context.Students.FirstOrDefaultAsync(s => s.TrainerId == trainer.Id);
            if (student != null)
            {
                context.StudentTransformations.Add(new StudentTransformation
                {
                    Id = Guid.NewGuid(), TrainerId = trainer.Id, StudentId = student.Id,
                    BeforePhotoUrl = "https://placehold.co/400x600/1a1a2e/ffffff?text=Antes",
                    AfterPhotoUrl = "https://placehold.co/400x600/0f3460/ffffff?text=Depois",
                    Description = "Transformação em 2 meses: -4.7kg de gordura, ganho de músculo e muito mais disposição!",
                    ApprovedByStudent = true, Published = true
                });
            }
        }

        // Add extra progress records if only 1 exists
        var progressCount = await context.StudentProgressRecords.CountAsync();
        if (progressCount <= 1)
        {
            var student = await context.Students.FirstOrDefaultAsync(s => s.TrainerId == trainer.Id);
            var trainerUser = await context.Users.FirstOrDefaultAsync(u => u.Role == UserRole.Trainer);
            var studentUser = await context.Users.FirstOrDefaultAsync(u => u.Role == UserRole.Student);

            if (student != null && trainerUser != null && studentUser != null)
            {
                await context.StudentProgressRecords.AddRangeAsync(
                    new StudentProgress
                    {
                        Id = Guid.NewGuid(), StudentId = student.Id, TrainerId = trainer.Id,
                        Weight = 85.0m, Height = 178m, Chest = 98m, Waist = 88m, Abdomen = 91m, Hip = 99m, BodyFatPercentage = 18.5m,
                        ProgressDate = DateTime.UtcNow.AddMonths(-2),
                        CreatedByUserId = trainerUser.Id, CreatedByRole = ProgressCreatedByRole.Trainer,
                        Notes = "Avaliação inicial — início do programa"
                    },
                    new StudentProgress
                    {
                        Id = Guid.NewGuid(), StudentId = student.Id, TrainerId = trainer.Id,
                        Weight = 80.3m, Height = 178m, Chest = 102m, Waist = 82m, Abdomen = 85m, Hip = 96m, BodyFatPercentage = 14.8m,
                        ProgressDate = DateTime.UtcNow.AddDays(-7),
                        CreatedByUserId = studentUser.Id, CreatedByRole = ProgressCreatedByRole.Student,
                        Notes = "Me sinto muito melhor! Roupas estão mais folgadas."
                    }
                );
            }
        }

        // Add progress photos if none exist
        var hasPhotos = await context.StudentProgressPhotos.AnyAsync();
        if (!hasPhotos)
        {
            var student = await context.Students.FirstOrDefaultAsync(s => s.TrainerId == trainer.Id);
            var trainerUser = await context.Users.FirstOrDefaultAsync(u => u.Role == UserRole.Trainer);
            var studentUser = await context.Users.FirstOrDefaultAsync(u => u.Role == UserRole.Student);

            if (student != null && trainerUser != null && studentUser != null)
            {
                await context.StudentProgressPhotos.AddRangeAsync(
                    new StudentProgressPhoto
                    {
                        Id = Guid.NewGuid(), StudentId = student.Id, TrainerId = trainer.Id,
                        ImageUrl = "https://placehold.co/400x600/1a1a2e/ffffff?text=Antes",
                        Description = "Foto inicial — frente",
                        PhotoDate = DateTime.UtcNow.AddMonths(-2),
                        CreatedByUserId = trainerUser.Id, CreatedByRole = ProgressCreatedByRole.Trainer
                    },
                    new StudentProgressPhoto
                    {
                        Id = Guid.NewGuid(), StudentId = student.Id, TrainerId = trainer.Id,
                        ImageUrl = "https://placehold.co/400x600/0f3460/ffffff?text=Depois",
                        Description = "Foto com 2 meses de treino — frente",
                        PhotoDate = DateTime.UtcNow.AddDays(-7),
                        CreatedByUserId = studentUser.Id, CreatedByRole = ProgressCreatedByRole.Student
                    }
                );
            }
        }

        await context.SaveChangesAsync();

        await EnsureExploreTrainerAsync(
            context,
            "trainer.poa@test.com",
            "Marina Rocha",
            "Marina Performance",
            "marina-performance",
            "Porto Alegre",
            "RS",
            "Moinhos de Vento",
            -30.027704,
            -51.228735,
            "InPerson",
            "Emagrecimento,Funcional",
            "Treinos presenciais para condicionamento e emagrecimento."
        );
        await EnsureExploreTrainerAsync(
            context,
            "trainer.canoas@test.com",
            "Lucas Farias",
            "Lucas Fit",
            "lucas-fit-canoas",
            "Canoas",
            "RS",
            "Centro",
            -29.917881,
            -51.183228,
            "Hybrid",
            "Hipertrofia,Força",
            "Acompanhamento híbrido para ganho de massa e força."
        );
        await EnsureExploreTrainerAsync(
            context,
            "trainer.scs@test.com",
            "Paula Martins",
            "Paula Trainer",
            "paula-trainer-scs",
            "Santa Cruz do Sul",
            "RS",
            "Centro",
            -29.722019,
            -52.434444,
            "InPerson",
            "Reabilitação,Funcional",
            "Treinos personalizados com foco em mobilidade e saúde."
        );
        await EnsureExploreTrainerAsync(
            context,
            "trainer.sp@test.com",
            "Renato Alves",
            "Renato Personal",
            "renato-personal-sp",
            "São Paulo",
            "SP",
            "Vila Mariana",
            -23.589949,
            -46.634596,
            "Hybrid",
            "Hipertrofia,Emagrecimento",
            "Consultoria presencial e online para evolução consistente."
        );
        await EnsureExploreTrainerAsync(
            context,
            "trainer.online@test.com",
            "Carla Mendes",
            "Carla Online Coach",
            "carla-online-coach",
            "Remoto",
            "BR",
            null,
            null,
            null,
            "Online",
            "Consultoria Online,Emagrecimento",
            "Atendimento 100% online com plano semanal."
        );
    }

    private static async Task EnsureExploreTrainerAsync(
        AppDbContext context,
        string email,
        string name,
        string brandName,
        string slug,
        string city,
        string state,
        string? neighborhood,
        double? latitude,
        double? longitude,
        string serviceMode,
        string specialties,
        string bio)
    {
        var normalizedEmail = email.Trim().ToLowerInvariant();
        var user = await context.Users.FirstOrDefaultAsync(u => u.Email == normalizedEmail);
        if (user == null)
        {
            user = new User
            {
                Id = Guid.NewGuid(),
                Name = name,
                Email = normalizedEmail,
                PasswordHash = BCrypt.Net.BCrypt.HashPassword("123456"),
                Role = UserRole.Trainer,
                IsActive = true
            };
            context.Users.Add(user);
            await context.SaveChangesAsync();
        }

        var trainer = await context.Trainers.FirstOrDefaultAsync(t => t.UserId == user.Id);
        if (trainer == null)
        {
            trainer = new Trainer
            {
                Id = Guid.NewGuid(),
                UserId = user.Id,
                BrandName = brandName
            };
            context.Trainers.Add(trainer);
        }

        trainer.BrandName = brandName;
        trainer.City = city;
        trainer.State = state;
        trainer.Neighborhood = neighborhood;
        trainer.Latitude = latitude;
        trainer.Longitude = longitude;
        trainer.ServiceMode = serviceMode;
        trainer.Specialties = specialties;
        trainer.Bio = bio;
        trainer.PublicSlug = slug;
        trainer.PublicHeadline = $"Personal Trainer - {city}/{state}";
        trainer.PublicDescription = bio;
        trainer.PublicPageEnabled = true;
        trainer.PublicSearchEnabled = true;
        trainer.AcceptingStudents = true;
        trainer.ShowInstagram = true;
        trainer.ShowTestimonials = true;

        await context.SaveChangesAsync();
    }
}


