using System;
using System.Globalization;
using System.Linq;
using System.Text;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FitPlatform.Infrastructure.Migrations
{
    /// <summary>
    /// V23 — Catálogo Essencial / Pro / Pro Fundador e endurecimento de cobrança.
    ///
    /// Esquema: colunas de ciclo de vida e snapshot de contrato em TrainerSubscriptions,
    /// PlanBillingOptions.AbacatePayProductId → ProviderProductId (rename, preserva dados),
    /// PaymentWebhookLogs.Outcome e índice único filtrado de um único Pending por trainer.
    ///
    /// Dados (idempotente):
    ///  1. Backup do catálogo atual em tabelas __V23_Backup_* (usadas pelo Down).
    ///  2. Snapshot em cada assinatura do produto e do preço realmente contratados, ANTES de mudar preços.
    ///  3. Upsert de ESSENCIAL, PRO e PRO_FUNDADOR (planos, preços e opções). Produtos de opções cujo
    ///     preço mudou ficam NULL até serem configurados (AbacatePay:Products ou endpoint Owner).
    ///  4. BASIC e GROWTH ocultos e fora de venda (sem exclusão).
    ///  5. Features e plan-features.
    ///  6. Assinaturas BASIC passam a PRO mantendo ProviderProductId e ContractedPriceInCents.
    ///  7. Onboardings em andamento no BASIC passam a PRO.
    ///
    /// PlatformPlans.Code/HasUnlimitedStudents/IsPublic/IsComingSoon/IsAvailableForPurchase e
    /// IX_PlatformPlans_Code já existem (criados por SQL na V13); este migration só atualiza o snapshot.
    /// </summary>
    public partial class V23_PlansEssencialProBillingHardening : Migration
    {
        private const string EssencialId = "6E55E0C1-A23A-4C6E-9D6A-000000000001";
        private const string FundadorId = "6F0DAD07-A23A-4C6E-9D6A-000000000002";
        private const string ProSeedId = "6B70B70B-A23A-4C6E-9D6A-000000000003";

        private static readonly (string Code, string Name)[] Features =
        {
            ("STUDENTS", "Gestão de alunos"),
            ("EXERCISES", "Exercícios"),
            ("WORKOUTS", "Treinos"),
            ("WORKOUT_EXECUTION", "Execução de treino"),
            ("PROGRESS", "Progresso"),
            ("CHECKIN", "Check-in"),
            ("HABITS_NUTRITION", "Hábitos e nutrição"),
            ("PUBLIC_PAGE", "Página pública"),
            ("EXPLORE_LISTING", "Listagem no Explore"),
            ("LEADS", "Leads"),
            ("CHAT", "Chat"),
            ("SCHEDULE", "Agenda"),
            ("GAMIFICATION", "Gamificação"),
            ("POSTS_FEED", "Posts e feed"),
            ("SERVICE_SALES", "Venda de serviços")
        };

        private static readonly string[] EssencialFeatures =
            { "STUDENTS", "EXERCISES", "WORKOUTS", "WORKOUT_EXECUTION", "PROGRESS", "CHECKIN", "HABITS_NUTRITION" };

        // (ciclo, meses, desconto %)
        private static readonly (int Cycle, int Months, int Discount)[] Cycles = { (1, 1, 0), (2, 3, 10), (3, 6, 15), (4, 12, 20) };

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // ---------- Esquema ----------
            migrationBuilder.RenameColumn(
                name: "AbacatePayProductId",
                table: "PlanBillingOptions",
                newName: "ProviderProductId");

            migrationBuilder.AlterColumn<string>(
                name: "ProviderProductId",
                table: "PlanBillingOptions",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(max)",
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "AbacatePayCheckoutId",
                table: "TrainerSubscriptions",
                type: "nvarchar(450)",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(max)",
                oldNullable: true);

            migrationBuilder.AddColumn<DateTime>(name: "AbandonedAt", table: "TrainerSubscriptions", type: "datetime2", nullable: true);
            migrationBuilder.AddColumn<bool>(name: "CancelAtPeriodEnd", table: "TrainerSubscriptions", type: "bit", nullable: false, defaultValue: false);
            migrationBuilder.AddColumn<DateTime>(name: "CancelRequestedAt", table: "TrainerSubscriptions", type: "datetime2", nullable: true);
            migrationBuilder.AddColumn<DateTime>(name: "CanceledAt", table: "TrainerSubscriptions", type: "datetime2", nullable: true);
            migrationBuilder.AddColumn<int>(name: "ContractedPriceInCents", table: "TrainerSubscriptions", type: "int", nullable: true);
            migrationBuilder.AddColumn<DateTime>(name: "ExpiredAt", table: "TrainerSubscriptions", type: "datetime2", nullable: true);
            migrationBuilder.AddColumn<DateTime>(name: "LastProviderEventAt", table: "TrainerSubscriptions", type: "datetime2", nullable: true);
            migrationBuilder.AddColumn<Guid>(name: "LegacyPlatformPlanId", table: "TrainerSubscriptions", type: "uniqueidentifier", nullable: true);
            migrationBuilder.AddColumn<DateTime>(name: "PastDueSince", table: "TrainerSubscriptions", type: "datetime2", nullable: true);
            migrationBuilder.AddColumn<Guid>(name: "PlanBillingOptionId", table: "TrainerSubscriptions", type: "uniqueidentifier", nullable: true);
            migrationBuilder.AddColumn<string>(name: "ProviderProductId", table: "TrainerSubscriptions", type: "nvarchar(100)", maxLength: 100, nullable: true);
            migrationBuilder.AddColumn<Guid>(name: "ReplacesSubscriptionId", table: "TrainerSubscriptions", type: "uniqueidentifier", nullable: true);
            migrationBuilder.AddColumn<DateTime>(name: "ScheduledChangeRequestedAt", table: "TrainerSubscriptions", type: "datetime2", nullable: true);
            migrationBuilder.AddColumn<Guid>(name: "ScheduledPlanBillingOptionId", table: "TrainerSubscriptions", type: "uniqueidentifier", nullable: true);
            migrationBuilder.AddColumn<string>(name: "Outcome", table: "PaymentWebhookLogs", type: "nvarchar(30)", maxLength: 30, nullable: true);

            // ---------- Dados ----------
            migrationBuilder.Sql(BackupSql);
            migrationBuilder.Sql(SnapshotContractsSql);
            migrationBuilder.Sql(CatalogSql());
            migrationBuilder.Sql(FeaturesSql());
            migrationBuilder.Sql(MoveBasicToProSql);
            migrationBuilder.Sql(AbandonDuplicatePendingsSql);

            // ---------- Índices e FKs ----------
            migrationBuilder.CreateIndex(name: "IX_TrainerSubscriptions_AbacatePayCheckoutId", table: "TrainerSubscriptions", column: "AbacatePayCheckoutId");
            migrationBuilder.CreateIndex(name: "IX_TrainerSubscriptions_PlanBillingOptionId", table: "TrainerSubscriptions", column: "PlanBillingOptionId");
            migrationBuilder.CreateIndex(name: "IX_TrainerSubscriptions_ScheduledPlanBillingOptionId", table: "TrainerSubscriptions", column: "ScheduledPlanBillingOptionId");
            migrationBuilder.CreateIndex(name: "IX_TrainerSubscriptions_Status_EndDate", table: "TrainerSubscriptions", columns: new[] { "Status", "EndDate" });
            migrationBuilder.CreateIndex(
                name: "IX_TrainerSubscriptions_TrainerId_Pending",
                table: "TrainerSubscriptions",
                column: "TrainerId",
                unique: true,
                filter: "[Status] = 2");

            migrationBuilder.AddForeignKey(
                name: "FK_TrainerSubscriptions_PlanBillingOptions_PlanBillingOptionId",
                table: "TrainerSubscriptions",
                column: "PlanBillingOptionId",
                principalTable: "PlanBillingOptions",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_TrainerSubscriptions_PlanBillingOptions_ScheduledPlanBillingOptionId",
                table: "TrainerSubscriptions",
                column: "ScheduledPlanBillingOptionId",
                principalTable: "PlanBillingOptions",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(name: "FK_TrainerSubscriptions_PlanBillingOptions_PlanBillingOptionId", table: "TrainerSubscriptions");
            migrationBuilder.DropForeignKey(name: "FK_TrainerSubscriptions_PlanBillingOptions_ScheduledPlanBillingOptionId", table: "TrainerSubscriptions");
            migrationBuilder.DropIndex(name: "IX_TrainerSubscriptions_AbacatePayCheckoutId", table: "TrainerSubscriptions");
            migrationBuilder.DropIndex(name: "IX_TrainerSubscriptions_PlanBillingOptionId", table: "TrainerSubscriptions");
            migrationBuilder.DropIndex(name: "IX_TrainerSubscriptions_ScheduledPlanBillingOptionId", table: "TrainerSubscriptions");
            migrationBuilder.DropIndex(name: "IX_TrainerSubscriptions_Status_EndDate", table: "TrainerSubscriptions");
            migrationBuilder.DropIndex(name: "IX_TrainerSubscriptions_TrainerId_Pending", table: "TrainerSubscriptions");

            migrationBuilder.Sql(DownDataSql);

            migrationBuilder.DropColumn(name: "AbandonedAt", table: "TrainerSubscriptions");
            migrationBuilder.DropColumn(name: "CancelAtPeriodEnd", table: "TrainerSubscriptions");
            migrationBuilder.DropColumn(name: "CancelRequestedAt", table: "TrainerSubscriptions");
            migrationBuilder.DropColumn(name: "CanceledAt", table: "TrainerSubscriptions");
            migrationBuilder.DropColumn(name: "ContractedPriceInCents", table: "TrainerSubscriptions");
            migrationBuilder.DropColumn(name: "ExpiredAt", table: "TrainerSubscriptions");
            migrationBuilder.DropColumn(name: "LastProviderEventAt", table: "TrainerSubscriptions");
            migrationBuilder.DropColumn(name: "LegacyPlatformPlanId", table: "TrainerSubscriptions");
            migrationBuilder.DropColumn(name: "PastDueSince", table: "TrainerSubscriptions");
            migrationBuilder.DropColumn(name: "PlanBillingOptionId", table: "TrainerSubscriptions");
            migrationBuilder.DropColumn(name: "ProviderProductId", table: "TrainerSubscriptions");
            migrationBuilder.DropColumn(name: "ReplacesSubscriptionId", table: "TrainerSubscriptions");
            migrationBuilder.DropColumn(name: "ScheduledChangeRequestedAt", table: "TrainerSubscriptions");
            migrationBuilder.DropColumn(name: "ScheduledPlanBillingOptionId", table: "TrainerSubscriptions");
            migrationBuilder.DropColumn(name: "Outcome", table: "PaymentWebhookLogs");

            migrationBuilder.AlterColumn<string>(
                name: "AbacatePayCheckoutId",
                table: "TrainerSubscriptions",
                type: "nvarchar(max)",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(450)",
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "ProviderProductId",
                table: "PlanBillingOptions",
                type: "nvarchar(max)",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(100)",
                oldMaxLength: 100,
                oldNullable: true);

            migrationBuilder.RenameColumn(
                name: "ProviderProductId",
                table: "PlanBillingOptions",
                newName: "AbacatePayProductId");
        }

        // =====================================================================
        // SQL
        // =====================================================================

        private const string BackupSql = """
            IF OBJECT_ID('dbo.__V23_Backup_Plans', 'U') IS NULL
            BEGIN
                SELECT Id, Code, Name, Description, MonthlyPrice, MaxActiveStudents, HasUnlimitedStudents,
                       Active, IsPublic, IsComingSoon, IsAvailableForPurchase
                INTO dbo.__V23_Backup_Plans FROM dbo.PlatformPlans;

                SELECT Id, PlatformPlanId, BillingCycle, Price, Active
                INTO dbo.__V23_Backup_Prices FROM dbo.PlatformPlanPrices;

                SELECT Id, PlatformPlanId, BillingCycle, MonthsCount, CycleDiscountPercent, BasePriceInCents,
                       FinalPriceInCents, ProviderProductId, IsActive
                INTO dbo.__V23_Backup_Options FROM dbo.PlanBillingOptions;

                SELECT Id INTO dbo.__V23_Backup_Features FROM dbo.PlatformFeatures;

                SELECT Id, Enabled INTO dbo.__V23_Backup_PlanFeatures FROM dbo.PlatformPlanFeatures;

                SELECT Id, SelectedPlatformPlanId, SelectedPlatformPlanPriceId
                INTO dbo.__V23_Backup_Onboardings FROM dbo.TrainerOnboardings
                WHERE Status IN (1, 2) AND SelectedPlatformPlanId IS NOT NULL;
            END;
            """;

        // Produto e preço realmente contratados, gravados antes de qualquer mudança de catálogo.
        // Produto: o do checkout salvo no pagamento (RawPayload) quando existir; senão o da opção na época.
        private const string SnapshotContractsSql = """
            UPDATE ts
            SET
                ts.ProviderProductId = COALESCE(
                    ts.ProviderProductId,
                    (SELECT TOP 1 j.ProductId
                     FROM dbo.TrainerPayments tp
                     CROSS APPLY (SELECT CASE WHEN ISJSON(tp.RawPayload) = 1
                                              THEN COALESCE(JSON_VALUE(tp.RawPayload, '$.data.items[0].id'),
                                                            JSON_VALUE(tp.RawPayload, '$.items[0].id'))
                                         END AS ProductId) j
                     WHERE tp.TrainerSubscriptionId = ts.Id AND j.ProductId LIKE 'prod[_]%'
                     ORDER BY tp.CreatedAt),
                    pbo.ProviderProductId),
                ts.ContractedPriceInCents = COALESCE(ts.ContractedPriceInCents, NULLIF(ts.FinalAmountInCents, 0), pbo.FinalPriceInCents),
                ts.PlanBillingOptionId = COALESCE(ts.PlanBillingOptionId, pbo.Id)
            FROM dbo.TrainerSubscriptions ts
            LEFT JOIN dbo.PlanBillingOptions pbo
                ON pbo.PlatformPlanId = ts.PlatformPlanId AND pbo.BillingCycle = ts.BillingCycle;
            """;

        private static string CatalogSql()
        {
            var sb = new StringBuilder();
            sb.AppendLine($"""
                DECLARE @now datetime2 = SYSUTCDATETIME();

                -- ESSENCIAL
                IF NOT EXISTS (SELECT 1 FROM dbo.PlatformPlans WHERE Code = 'ESSENCIAL')
                    INSERT INTO dbo.PlatformPlans (Id, Code, Name, Description, MonthlyPrice, MaxActiveStudents, HasUnlimitedStudents, Active, IsPublic, IsComingSoon, IsAvailableForPurchase, CreatedAt, UpdatedAt)
                    VALUES ('{EssencialId}', 'ESSENCIAL', N'Essencial', N'Para organizar alunos, treinos e evolução em um só lugar.', 29.90, 15, 0, 1, 1, 0, 1, @now, @now);
                UPDATE dbo.PlatformPlans
                SET Name = N'Essencial', Description = N'Para organizar alunos, treinos e evolução em um só lugar.', MonthlyPrice = 29.90,
                    MaxActiveStudents = 15, HasUnlimitedStudents = 0, Active = 1, IsPublic = 1, IsComingSoon = 0, IsAvailableForPurchase = 1, UpdatedAt = @now
                WHERE Code = 'ESSENCIAL';

                -- PRO
                IF NOT EXISTS (SELECT 1 FROM dbo.PlatformPlans WHERE Code = 'PRO')
                    INSERT INTO dbo.PlatformPlans (Id, Code, Name, Description, MonthlyPrice, MaxActiveStudents, HasUnlimitedStudents, Active, IsPublic, IsComingSoon, IsAvailableForPurchase, CreatedAt, UpdatedAt)
                    VALUES ('{ProSeedId}', 'PRO', N'Pro', N'Alunos ilimitados, página pública, Explore, leads, chat, agenda e gamificação.', 59.90, 0, 1, 1, 1, 0, 1, @now, @now);
                UPDATE dbo.PlatformPlans
                SET Name = N'Pro', Description = N'Alunos ilimitados, página pública, Explore, leads, chat, agenda e gamificação.', MonthlyPrice = 59.90,
                    MaxActiveStudents = 0, HasUnlimitedStudents = 1, Active = 1, IsPublic = 1, IsComingSoon = 0, IsAvailableForPurchase = 1, UpdatedAt = @now
                WHERE Code = 'PRO';

                -- PRO_FUNDADOR (não público; vendido só pela rota /fundador)
                IF NOT EXISTS (SELECT 1 FROM dbo.PlatformPlans WHERE Code = 'PRO_FUNDADOR')
                    INSERT INTO dbo.PlatformPlans (Id, Code, Name, Description, MonthlyPrice, MaxActiveStudents, HasUnlimitedStudents, Active, IsPublic, IsComingSoon, IsAvailableForPurchase, CreatedAt, UpdatedAt)
                    VALUES ('{FundadorId}', 'PRO_FUNDADOR', N'Pro Fundador', N'Oferta de lançamento: tudo do Pro por R$ 29,90/mês.', 29.90, 0, 1, 1, 0, 0, 1, @now, @now);
                UPDATE dbo.PlatformPlans
                SET Name = N'Pro Fundador', Description = N'Oferta de lançamento: tudo do Pro por R$ 29,90/mês.', MonthlyPrice = 29.90,
                    MaxActiveStudents = 0, HasUnlimitedStudents = 1, Active = 1, IsPublic = 0, IsComingSoon = 0, IsAvailableForPurchase = 1, UpdatedAt = @now
                WHERE Code = 'PRO_FUNDADOR';

                -- BASIC e GROWTH: ocultos, fora de venda, sem exclusão.
                UPDATE dbo.PlatformPlans SET IsPublic = 0, IsAvailableForPurchase = 0, IsComingSoon = 0, UpdatedAt = @now
                WHERE Code IN ('BASIC', 'GROWTH');
                UPDATE pbo SET pbo.IsActive = 0, pbo.UpdatedAt = @now
                FROM dbo.PlanBillingOptions pbo INNER JOIN dbo.PlatformPlans p ON p.Id = pbo.PlatformPlanId
                WHERE p.Code IN ('BASIC', 'GROWTH');

                DECLARE @planId uniqueidentifier;
                """);

            AppendPlanCycles(sb, "ESSENCIAL", 2990, new[] { 2990, 8073, 15249, 28704 }, allCycles: true);
            AppendPlanCycles(sb, "PRO", 5990, new[] { 5990, 16173, 30549, 57504 }, allCycles: true);
            AppendPlanCycles(sb, "PRO_FUNDADOR", 2990, new[] { 2990 }, allCycles: false);
            return sb.ToString();
        }

        private static void AppendPlanCycles(StringBuilder sb, string code, int monthlyCents, int[] finals, bool allCycles)
        {
            sb.AppendLine($"SET @planId = (SELECT Id FROM dbo.PlatformPlans WHERE Code = '{code}');");
            for (var i = 0; i < Cycles.Length; i++)
            {
                var (cycle, months, discount) = Cycles[i];
                if (!allCycles && cycle != 1)
                {
                    // Fundador: só mensal. Outros ciclos desativados se existirem.
                    sb.AppendLine($"UPDATE dbo.PlatformPlanPrices SET Active = 0, UpdatedAt = @now WHERE PlatformPlanId = @planId AND BillingCycle = {cycle};");
                    sb.AppendLine($"UPDATE dbo.PlanBillingOptions SET IsActive = 0, UpdatedAt = @now WHERE PlatformPlanId = @planId AND BillingCycle = {cycle};");
                    continue;
                }

                var final = finals[i];
                var basePrice = monthlyCents * months;
                var priceReais = (final / 100m).ToString("0.00", CultureInfo.InvariantCulture);
                sb.AppendLine($"""
                    UPDATE dbo.PlatformPlanPrices SET Price = {priceReais}, Active = 1, UpdatedAt = @now
                    WHERE PlatformPlanId = @planId AND BillingCycle = {cycle};
                    IF @@ROWCOUNT = 0
                        INSERT INTO dbo.PlatformPlanPrices (Id, PlatformPlanId, BillingCycle, Price, Active, CreatedAt, UpdatedAt)
                        VALUES (NEWID(), @planId, {cycle}, {priceReais}, 1, @now, @now);

                    -- Produto só é mantido se o preço não mudou: preço novo exige produto novo na AbacatePay.
                    UPDATE dbo.PlanBillingOptions
                    SET ProviderProductId = CASE WHEN FinalPriceInCents = {final} THEN ProviderProductId ELSE NULL END,
                        MonthsCount = {months}, CycleDiscountPercent = {discount}, BasePriceInCents = {basePrice},
                        FinalPriceInCents = {final}, IsActive = 1, UpdatedAt = @now
                    WHERE PlatformPlanId = @planId AND BillingCycle = {cycle};
                    IF @@ROWCOUNT = 0
                        INSERT INTO dbo.PlanBillingOptions (Id, PlatformPlanId, BillingCycle, MonthsCount, CycleDiscountPercent, BasePriceInCents, FinalPriceInCents, ProviderProductId, IsActive, CreatedAt, UpdatedAt)
                        VALUES (NEWID(), @planId, {cycle}, {months}, {discount}, {basePrice}, {final}, NULL, 1, @now, @now);
                    """);
            }
        }

        private static string FeaturesSql()
        {
            var sb = new StringBuilder();
            sb.AppendLine("DECLARE @now datetime2 = SYSUTCDATETIME();");
            foreach (var (code, name) in Features)
            {
                sb.AppendLine($"""
                    IF NOT EXISTS (SELECT 1 FROM dbo.PlatformFeatures WHERE Code = '{code}')
                        INSERT INTO dbo.PlatformFeatures (Id, Code, Name, Description, Active, CreatedAt, UpdatedAt)
                        VALUES (NEWID(), '{code}', N'{name}', NULL, 1, @now, @now);
                    UPDATE dbo.PlatformFeatures SET Active = 1, UpdatedAt = @now WHERE Code = '{code}';
                    """);
            }

            var allCodes = string.Join(", ", Features.Select(f => $"'{f.Code}'"));
            var essCodes = string.Join(", ", EssencialFeatures.Select(c => $"'{c}'"));
            sb.AppendLine($"""
                -- Garante a linha plano x feature para todos os planos do catálogo.
                INSERT INTO dbo.PlatformPlanFeatures (Id, PlatformPlanId, PlatformFeatureId, Enabled, CreatedAt, UpdatedAt)
                SELECT NEWID(), p.Id, f.Id, 0, @now, @now
                FROM dbo.PlatformPlans p
                CROSS JOIN dbo.PlatformFeatures f
                WHERE p.Code IN ('ESSENCIAL', 'PRO', 'PRO_FUNDADOR', 'BASIC', 'GROWTH')
                  AND f.Code IN ({allCodes})
                  AND NOT EXISTS (SELECT 1 FROM dbo.PlatformPlanFeatures x WHERE x.PlatformPlanId = p.Id AND x.PlatformFeatureId = f.Id);

                UPDATE pf
                SET pf.Enabled = CASE
                        WHEN p.Code = 'ESSENCIAL' THEN CASE WHEN f.Code IN ({essCodes}) THEN 1 ELSE 0 END
                        ELSE 1
                    END,
                    pf.UpdatedAt = @now
                FROM dbo.PlatformPlanFeatures pf
                INNER JOIN dbo.PlatformPlans p ON p.Id = pf.PlatformPlanId
                INNER JOIN dbo.PlatformFeatures f ON f.Id = pf.PlatformFeatureId
                WHERE p.Code IN ('ESSENCIAL', 'PRO', 'PRO_FUNDADOR', 'BASIC', 'GROWTH')
                  AND f.Code IN ({allCodes});
                """);
            return sb.ToString();
        }

        // Assinaturas e onboardings do BASIC passam ao PRO. ProviderProductId e ContractedPriceInCents
        // (já gravados no snapshot) não mudam: a AbacatePay continua cobrando o produto original.
        private const string MoveBasicToProSql = """
            DECLARE @now datetime2 = SYSUTCDATETIME();
            DECLARE @pro uniqueidentifier = (SELECT Id FROM dbo.PlatformPlans WHERE Code = 'PRO');

            IF @pro IS NOT NULL
            BEGIN
                UPDATE ts
                SET ts.LegacyPlatformPlanId = ts.PlatformPlanId,
                    ts.PlatformPlanId = @pro,
                    ts.PlatformPlanPriceId = COALESCE(
                        (SELECT TOP 1 pp.Id FROM dbo.PlatformPlanPrices pp WHERE pp.PlatformPlanId = @pro AND pp.BillingCycle = ts.BillingCycle),
                        ts.PlatformPlanPriceId),
                    ts.PlanBillingOptionId = COALESCE(
                        (SELECT TOP 1 o.Id FROM dbo.PlanBillingOptions o WHERE o.PlatformPlanId = @pro AND o.BillingCycle = ts.BillingCycle),
                        ts.PlanBillingOptionId),
                    ts.UpdatedAt = @now
                FROM dbo.TrainerSubscriptions ts
                INNER JOIN dbo.PlatformPlans p ON p.Id = ts.PlatformPlanId
                WHERE p.Code = 'BASIC';

                UPDATE o
                SET o.SelectedPlatformPlanId = @pro,
                    o.SelectedPlatformPlanPriceId = (SELECT TOP 1 pp.Id FROM dbo.PlatformPlanPrices pp
                                                     WHERE pp.PlatformPlanId = @pro AND pp.BillingCycle = COALESCE(o.BillingCycle, 1)),
                    o.UpdatedAt = @now
                FROM dbo.TrainerOnboardings o
                INNER JOIN dbo.PlatformPlans p ON p.Id = o.SelectedPlatformPlanId
                WHERE p.Code = 'BASIC' AND o.Status IN (1, 2);
            END;
            """;

        // O índice único exige no máximo um Pending por trainer: os mais antigos viram Abandoned.
        private const string AbandonDuplicatePendingsSql = """
            ;WITH p AS (
                SELECT Id, ROW_NUMBER() OVER (PARTITION BY TrainerId ORDER BY CreatedAt DESC, Id) AS rn
                FROM dbo.TrainerSubscriptions
                WHERE Status = 2
            )
            UPDATE ts SET ts.Status = 6, ts.AbandonedAt = SYSUTCDATETIME(), ts.UpdatedAt = SYSUTCDATETIME()
            FROM dbo.TrainerSubscriptions ts
            INNER JOIN p ON p.Id = ts.Id
            WHERE p.rn > 1;
            """;

        private const string DownDataSql = """
            DECLARE @now datetime2 = SYSUTCDATETIME();

            -- Status novos voltam aos equivalentes anteriores.
            UPDATE dbo.TrainerSubscriptions SET Status = 1 WHERE Status = 5; -- PastDue -> Active
            UPDATE dbo.TrainerSubscriptions SET Status = 4 WHERE Status = 6; -- Abandoned -> Canceled

            -- Assinaturas migradas voltam ao plano original.
            UPDATE ts
            SET ts.PlatformPlanId = ts.LegacyPlatformPlanId,
                ts.PlatformPlanPriceId = COALESCE(
                    (SELECT TOP 1 pp.Id FROM dbo.PlatformPlanPrices pp WHERE pp.PlatformPlanId = ts.LegacyPlatformPlanId AND pp.BillingCycle = ts.BillingCycle),
                    ts.PlatformPlanPriceId),
                ts.UpdatedAt = @now
            FROM dbo.TrainerSubscriptions ts
            WHERE ts.LegacyPlatformPlanId IS NOT NULL;

            IF OBJECT_ID('dbo.__V23_Backup_Plans', 'U') IS NOT NULL
            BEGIN
                UPDATE o
                SET o.SelectedPlatformPlanId = b.SelectedPlatformPlanId,
                    o.SelectedPlatformPlanPriceId = b.SelectedPlatformPlanPriceId,
                    o.UpdatedAt = @now
                FROM dbo.TrainerOnboardings o
                INNER JOIN dbo.__V23_Backup_Onboardings b ON b.Id = o.Id
                WHERE o.Status IN (1, 2);

                -- Catálogo anterior.
                UPDATE p
                SET p.Name = b.Name, p.Description = b.Description, p.MonthlyPrice = b.MonthlyPrice,
                    p.MaxActiveStudents = b.MaxActiveStudents, p.HasUnlimitedStudents = b.HasUnlimitedStudents,
                    p.Active = b.Active, p.IsPublic = b.IsPublic, p.IsComingSoon = b.IsComingSoon,
                    p.IsAvailableForPurchase = b.IsAvailableForPurchase, p.UpdatedAt = @now
                FROM dbo.PlatformPlans p INNER JOIN dbo.__V23_Backup_Plans b ON b.Id = p.Id;

                UPDATE pp SET pp.Price = b.Price, pp.Active = b.Active, pp.UpdatedAt = @now
                FROM dbo.PlatformPlanPrices pp INNER JOIN dbo.__V23_Backup_Prices b ON b.Id = pp.Id;

                UPDATE o
                SET o.MonthsCount = b.MonthsCount, o.CycleDiscountPercent = b.CycleDiscountPercent,
                    o.BasePriceInCents = b.BasePriceInCents, o.FinalPriceInCents = b.FinalPriceInCents,
                    o.ProviderProductId = b.ProviderProductId, o.IsActive = b.IsActive, o.UpdatedAt = @now
                FROM dbo.PlanBillingOptions o INNER JOIN dbo.__V23_Backup_Options b ON b.Id = o.Id;

                UPDATE pf SET pf.Enabled = b.Enabled, pf.UpdatedAt = @now
                FROM dbo.PlatformPlanFeatures pf INNER JOIN dbo.__V23_Backup_PlanFeatures b ON b.Id = pf.Id;

                -- Linhas criadas pela V23: removidas quando nada as referencia; senão desativadas.
                DELETE pf FROM dbo.PlatformPlanFeatures pf
                WHERE NOT EXISTS (SELECT 1 FROM dbo.__V23_Backup_PlanFeatures b WHERE b.Id = pf.Id);

                DELETE f FROM dbo.PlatformFeatures f
                WHERE NOT EXISTS (SELECT 1 FROM dbo.__V23_Backup_Features b WHERE b.Id = f.Id)
                  AND NOT EXISTS (SELECT 1 FROM dbo.PlatformPlanFeatures pf WHERE pf.PlatformFeatureId = f.Id);

                UPDATE o SET o.IsActive = 0, o.UpdatedAt = @now
                FROM dbo.PlanBillingOptions o
                WHERE NOT EXISTS (SELECT 1 FROM dbo.__V23_Backup_Options b WHERE b.Id = o.Id);
                DELETE o FROM dbo.PlanBillingOptions o
                WHERE NOT EXISTS (SELECT 1 FROM dbo.__V23_Backup_Options b WHERE b.Id = o.Id)
                  AND NOT EXISTS (SELECT 1 FROM dbo.TrainerSubscriptions ts WHERE ts.PlanBillingOptionId = o.Id OR ts.ScheduledPlanBillingOptionId = o.Id);

                UPDATE pp SET pp.Active = 0, pp.UpdatedAt = @now
                FROM dbo.PlatformPlanPrices pp
                WHERE NOT EXISTS (SELECT 1 FROM dbo.__V23_Backup_Prices b WHERE b.Id = pp.Id);
                DELETE pp FROM dbo.PlatformPlanPrices pp
                WHERE NOT EXISTS (SELECT 1 FROM dbo.__V23_Backup_Prices b WHERE b.Id = pp.Id)
                  AND NOT EXISTS (SELECT 1 FROM dbo.TrainerSubscriptions ts WHERE ts.PlatformPlanPriceId = pp.Id)
                  AND NOT EXISTS (SELECT 1 FROM dbo.TrainerOnboardings ob WHERE ob.SelectedPlatformPlanPriceId = pp.Id);

                UPDATE p SET p.Active = 0, p.IsPublic = 0, p.IsAvailableForPurchase = 0, p.UpdatedAt = @now
                FROM dbo.PlatformPlans p
                WHERE NOT EXISTS (SELECT 1 FROM dbo.__V23_Backup_Plans b WHERE b.Id = p.Id);
                DELETE p FROM dbo.PlatformPlans p
                WHERE NOT EXISTS (SELECT 1 FROM dbo.__V23_Backup_Plans b WHERE b.Id = p.Id)
                  AND NOT EXISTS (SELECT 1 FROM dbo.TrainerSubscriptions ts WHERE ts.PlatformPlanId = p.Id)
                  AND NOT EXISTS (SELECT 1 FROM dbo.TrainerOnboardings ob WHERE ob.SelectedPlatformPlanId = p.Id)
                  AND NOT EXISTS (SELECT 1 FROM dbo.PlatformPlanPrices pp WHERE pp.PlatformPlanId = p.Id)
                  AND NOT EXISTS (SELECT 1 FROM dbo.PlanBillingOptions o WHERE o.PlatformPlanId = p.Id)
                  AND NOT EXISTS (SELECT 1 FROM dbo.PlatformPlanFeatures pf WHERE pf.PlatformPlanId = p.Id);

                DROP TABLE dbo.__V23_Backup_Onboardings;
                DROP TABLE dbo.__V23_Backup_PlanFeatures;
                DROP TABLE dbo.__V23_Backup_Features;
                DROP TABLE dbo.__V23_Backup_Options;
                DROP TABLE dbo.__V23_Backup_Prices;
                DROP TABLE dbo.__V23_Backup_Plans;
            END;
            """;
    }
}
